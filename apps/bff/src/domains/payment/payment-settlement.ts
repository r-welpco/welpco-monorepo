import { EntityManager } from "typeorm";
import {
  BookingRequest,
  BookingRequestStatus,
} from "../booking/entities/booking-request.entity";
import { BookingServiceReceipt } from "../booking/entities/booking-service-receipt.entity";
import { validateTransition } from "../booking/booking-state-machine";
import { PromoRedemption } from "../promotions/promo.entities";
import {
  BookingPayment,
  BookingPaymentKind,
  BookingPaymentRecordStatus,
} from "./entities/booking-payment.entity";
import type { WelperPayoutLedgerService } from "./welper-payout-ledger.service";
import { isStripeFeeSynced } from "./stripe-fee.util";

/** Shared by payment callbacks and dispute resolution. Caller owns the transaction. */
export async function settleCapturedServicePayment(
  manager: EntityManager,
  bookingId: string,
  upsertLedger: WelperPayoutLedgerService["upsertLedgerForReleasedBooking"],
  redeemPromo = async () => {
    await manager
      .getRepository(PromoRedemption)
      .update({ bookingId, state: "reserved" }, { state: "redeemed" });
  },
) {
  const bookingRepo = manager.getRepository(BookingRequest);
  const booking = await bookingRepo
    .createQueryBuilder("booking")
    .setLock("pessimistic_write")
    .where("booking.id = :bookingId", { bookingId })
    .getOne();
  if (
    !booking ||
    ![
      BookingRequestStatus.COMPLETED,
      BookingRequestStatus.PAYMENT_RELEASED,
    ].includes(booking.status)
  )
    return null;

  const receipt = await manager
    .getRepository(BookingServiceReceipt)
    .createQueryBuilder("receipt")
    .setLock("pessimistic_read")
    .where("receipt.booking_id = :bookingId", { bookingId })
    .getOne();
  if (!receipt) return null;
  const rows = await manager
    .getRepository(BookingPayment)
    .createQueryBuilder("payment")
    .setLock("pessimistic_write")
    .where("payment.booking_id = :bookingId", { bookingId })
    .andWhere("payment.payment_kind IN (:...kinds)", {
      kinds: [BookingPaymentKind.HOLD, BookingPaymentKind.DELTA_RECEIPT],
    })
    .getMany();
  if (
    rows.some((row) =>
      [
        BookingPaymentRecordStatus.AUTHORIZED,
        BookingPaymentRecordStatus.PENDING,
        BookingPaymentRecordStatus.REQUIRES_ACTION,
        BookingPaymentRecordStatus.FAILED,
      ].includes(row.status),
    )
  )
    return null;
  const captured = rows.filter(
    (row) =>
      row.status === BookingPaymentRecordStatus.CAPTURED &&
      row.capturedAt != null,
  );
  if (
    captured.reduce(
      (sum, row) => sum + (row.capturedAmountCents ?? row.amountCents),
      0,
    ) !== receipt.totalCents
  )
    return null;

  const newlyReleased = booking.status === BookingRequestStatus.COMPLETED;
  if (newlyReleased) {
    validateTransition(booking.status, BookingRequestStatus.PAYMENT_RELEASED);
    booking.status = BookingRequestStatus.PAYMENT_RELEASED;
  }
  // A reopened dispute must not move the original payout eligibility date.
  if (newlyReleased || !booking.paymentReleasedAt) {
    booking.paymentReleasedAt ??= new Date();
    await bookingRepo.save(booking);
  }
  const ledger = await upsertLedger(
    booking,
    receipt,
    {
      totalFeeCents: captured.reduce(
        (sum, row) => sum + (row.stripeFeeCents ?? 0),
        0,
      ),
      allSynced:
        captured.length > 0 &&
        captured.every((row) =>
          isStripeFeeSynced(row.stripeFeeCents, row.stripeBalanceTransactionId),
        ),
    },
    manager,
  );
  if (booking.promo) await redeemPromo();
  return { booking, newlyReleased, ledger, currency: receipt.currency };
}

/** Both charge and refund events report cumulative totals. Only a committed increase counts. */
export function recordRefundTotal(
  manager: EntityManager,
  payment: BookingPayment,
  totalCents: number,
  ledger: WelperPayoutLedgerService,
): Promise<number> {
  return manager.transaction(async tx => {
    // Same lock order as settlement, including across different charges for one booking.
    const lock = { mode: "pessimistic_write" as const };
    await tx.getRepository(BookingRequest).findOneOrFail({ where: { id: payment.bookingId }, lock });
    const payments = tx.getRepository(BookingPayment);
    const current = await payments.findOneOrFail({ where: { id: payment.id }, lock });
    const delta = totalCents - (current.refundedAmountCents ?? 0);
    if (delta <= 0) return 0;
    current.refundedAmountCents = totalCents;
    if (totalCents >= (current.capturedAmountCents ?? current.amountCents)) {
      current.fullyRefundedAt ??= new Date();
    }
    await payments.save(current);
    await ledger.applyRefundDelta(current.bookingId, delta, tx);
    return delta;
  });
}

/**
 * A refund that Stripe counted and then failed or cancelled lowers the cumulative total.
 * Only that case may decrease it: an out-of-order charge event never does.
 */
export function reverseRefundTotal(
  manager: EntityManager,
  payment: BookingPayment,
  totalCents: number,
  ledger: WelperPayoutLedgerService,
): Promise<number> {
  return manager.transaction(async tx => {
    const lock = { mode: "pessimistic_write" as const };
    await tx.getRepository(BookingRequest).findOneOrFail({ where: { id: payment.bookingId }, lock });
    const payments = tx.getRepository(BookingPayment);
    const current = await payments.findOneOrFail({ where: { id: payment.id }, lock });
    const restored = (current.refundedAmountCents ?? 0) - totalCents;
    if (restored <= 0) return 0;
    current.refundedAmountCents = totalCents;
    if (totalCents < (current.capturedAmountCents ?? current.amountCents)) current.fullyRefundedAt = null;
    await payments.save(current);
    await ledger.restoreRefund(current.bookingId, tx);
    return restored;
  });
}
