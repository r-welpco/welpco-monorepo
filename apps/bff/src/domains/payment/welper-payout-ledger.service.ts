import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import {
  computeWelperGrossCentsFromCustomerSubtotal,
  computeWelperRefundShareCents,
} from '../booking/booking-pricing';
import { BookingPayment, BookingPaymentRecordStatus } from './entities/booking-payment.entity';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import { PayoutBatch } from './entities/payout-batch.entity';
import { WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';
import { createStripeClient } from './stripe-client';
import { isStripeFeeSynced, syncStripeFeeForPaymentIntent } from './stripe-fee.util';
import { applyTotalsToBatch, computeTotalsFromLines } from './payout-batch-totals.util';
import { promoWelperRefundCents } from '../promotions/promo-pricing';
import { hasCapturedLateCancellationFee } from './payout-eligibility';

export const STRIPE_FEE_PENDING_REASON = 'stripe_fee_pending';
export const STRIPE_TAX_PENDING_REASON = 'stripe_tax_pending';

@Injectable()
export class WelperPayoutLedgerService {
  private readonly logger = new Logger(WelperPayoutLedgerService.name);
  private readonly stripe: Stripe | null;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(WelperPayoutLedger)
    private readonly ledgerRepo: Repository<WelperPayoutLedger>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    @InjectRepository(BookingServiceReceipt)
    private readonly receiptRepo: Repository<BookingServiceReceipt>,
    @InjectRepository(BookingPayment)
    private readonly bookingPaymentRepo: Repository<BookingPayment>,
    @InjectRepository(PayoutBatch)
    private readonly batchRepo: Repository<PayoutBatch>,
  ) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    this.stripe = key ? createStripeClient(key) : null;
  }

  async syncStripeFeesForBooking(bookingId: string): Promise<{ totalFeeCents: number; allSynced: boolean }> {
    if (!this.stripe) return { totalFeeCents: 0, allSynced: false };
    const rows = await this.bookingPaymentRepo.find({
      where: { bookingId, status: BookingPaymentRecordStatus.CAPTURED },
    });
    if (rows.length === 0) return { totalFeeCents: 0, allSynced: true };

    let totalFee = 0;
    let allSynced = true;
    for (const row of rows) {
      if (isStripeFeeSynced(row.stripeFeeCents, row.stripeBalanceTransactionId)) {
        totalFee += row.stripeFeeCents ?? 0;
        continue;
      }
      try {
        const { feeCents, balanceTransactionId, synced } = await syncStripeFeeForPaymentIntent(
          this.stripe,
          row.stripePaymentIntentId,
        );
        if (synced) {
          await this.bookingPaymentRepo.update(row.id, {
            stripeFeeCents: feeCents, stripeBalanceTransactionId: balanceTransactionId,
          });
          totalFee += feeCents;
        } else {
          allSynced = false;
        }
      } catch (err) {
        allSynced = false;
        this.logger.warn(`Stripe fee sync failed for PI ${row.stripePaymentIntentId}: ${(err as Error).message}`);
      }
    }
    return { totalFeeCents: totalFee, allSynced };
  }

  async recalculateBatchTotals(batchId: string, manager?: EntityManager): Promise<void> {
    const batches = manager?.getRepository(PayoutBatch) ?? this.batchRepo;
    const ledger = manager?.getRepository(WelperPayoutLedger) ?? this.ledgerRepo;
    const batch = await batches.findOne({ where: { id: batchId } });
    if (!batch) return;
    const lines = await ledger.find({
      where: {
        payoutBatchId: batchId,
        status: WelperPayoutLedgerStatus.SCHEDULED,
      },
    });
    applyTotalsToBatch(batch, computeTotalsFromLines(lines));
    await batches.save(batch);
  }

  /** Create or refresh ledger row when customer payment is fully captured. */
  async createLedgerForPaymentReleased(bookingId: string): Promise<WelperPayoutLedger | null> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
    });
    if (booking && hasCapturedLateCancellationFee(booking)) {
      return this.upsertLedgerForLateCancellationFee(booking);
    }
    if (!booking || booking.status !== BookingRequestStatus.PAYMENT_RELEASED) {
      return null;
    }
    if (!booking.paymentReleasedAt) {
      throw new BadRequestException('Booking missing payment_released_at');
    }

    const receipt = await this.receiptRepo.findOne({ where: { bookingId } });
    if (!receipt) {
      this.logger.warn(`No service receipt for booking ${bookingId}; skipping payout ledger`);
      return null;
    }

    const existing = await this.ledgerRepo.findOne({ where: { bookingId } });
    if (existing?.status === WelperPayoutLedgerStatus.TRANSFERRED) {
      return existing;
    }

    const { totalFeeCents, allSynced } = await this.syncStripeFeesForBooking(bookingId);
    return this.upsertLedgerForReleasedBooking(booking, receipt, {
      totalFeeCents,
      allSynced,
    });
  }

  async upsertLedgerForReleasedBooking(
    booking: BookingRequest,
    receipt: BookingServiceReceipt,
    fees: { totalFeeCents: number; allSynced: boolean },
    manager?: EntityManager,
  ): Promise<WelperPayoutLedger> {
    if (!booking.paymentReleasedAt) {
      throw new BadRequestException('Booking missing payment_released_at');
    }
    const ledgerRepo = manager ? manager.getRepository(WelperPayoutLedger) : this.ledgerRepo;
    const existing = await ledgerRepo.findOne({
      where: { bookingId: booking.id },
    });
    if (existing?.status === WelperPayoutLedgerStatus.TRANSFERRED) {
      return existing;
    }

    const { totalFeeCents, allSynced } = fees;
    const originalSubtotalCents = receipt.originalSubtotalCents ?? receipt.subtotalCents;
    const welperGrossCents = computeWelperGrossCentsFromCustomerSubtotal(originalSubtotalCents);
    const platformGrossCents = receipt.subtotalCents - welperGrossCents;
    let welperRefundCents = existing?.welperRefundCents ?? 0;
    if (!existing || receipt.discountCents > 0) {
      const payments = await (manager ? manager.getRepository(BookingPayment) : this.bookingPaymentRepo).find({ where: { bookingId: booking.id } });
      const refundedCents = payments.reduce((sum, payment) => sum + (payment.refundedAmountCents ?? 0), 0);
      // A refund can arrive before settlement creates the first ledger line.
      const share = receipt.discountCents > 0
        ? promoWelperRefundCents(welperGrossCents, refundedCents, receipt.totalCents)
        : computeWelperRefundShareCents(refundedCents, receipt.subtotalCents, receipt.totalCents);
      welperRefundCents = Math.max(welperRefundCents, share);
    }
    const welperNetCents = Math.max(0, welperGrossCents - welperRefundCents);

    const feePending = !allSynced;
    const taxPending = receipt.stripeTaxTransactionStatus !== 'succeeded';
    const operationalPending = feePending || taxPending;
    const pendingReason = feePending
      ? STRIPE_FEE_PENDING_REASON
      : taxPending
        ? STRIPE_TAX_PENDING_REASON
        : null;
    const payload: Partial<WelperPayoutLedger> = {
      bookingId: booking.id,
      welperId: booking.welperId,
      customerId: booking.customerId,
      paymentReleasedAt: booking.paymentReleasedAt,
      customerSubtotalCents: receipt.subtotalCents,
      originalSubtotalCents,
      discountCents: receipt.discountCents ?? 0,
      customerTaxCents: receipt.taxCents,
      customerTotalCents: receipt.totalCents,
      welperGrossCents,
      welperRefundCents,
      welperNetCents,
      platformGrossCents,
      stripeFeeCents: feePending ? null : totalFeeCents,
      status: operationalPending
        ? WelperPayoutLedgerStatus.EXCLUDED
        : welperNetCents <= 0
          ? WelperPayoutLedgerStatus.EXCLUDED
          : existing?.status === WelperPayoutLedgerStatus.EXCLUDED &&
              existing.exclusionReason === STRIPE_FEE_PENDING_REASON
            ? WelperPayoutLedgerStatus.PENDING
            : existing?.status === WelperPayoutLedgerStatus.EXCLUDED
              ? WelperPayoutLedgerStatus.PENDING
              : (existing?.status ?? WelperPayoutLedgerStatus.PENDING),
      exclusionReason: pendingReason ?? (welperNetCents <= 0 ? 'fully_refunded' : null),
    };

    if (existing) {
      if (existing.status === WelperPayoutLedgerStatus.SCHEDULED) {
        Object.assign(existing, payload);
        return ledgerRepo.save(existing);
      }
      if (
        existing.status !== WelperPayoutLedgerStatus.EXCLUDED &&
        existing.status !== WelperPayoutLedgerStatus.FAILED
      ) {
        Object.assign(existing, payload);
        return ledgerRepo.save(existing);
      }
      if (existing.status === WelperPayoutLedgerStatus.EXCLUDED && welperNetCents > 0 && !operationalPending) {
        existing.status = WelperPayoutLedgerStatus.PENDING;
        existing.exclusionReason = null;
        Object.assign(existing, payload);
        return ledgerRepo.save(existing);
      }
      if (operationalPending) {
        Object.assign(existing, payload);
        return ledgerRepo.save(existing);
      }
      return existing;
    }

    return ledgerRepo.save(ledgerRepo.create(payload));
  }

  /**
   * The welper's share of a captured late cancellation fee. The fee is split
   * like one normal hour: the welper gets their own rate, the platform keeps
   * the service fee, and the line then follows the usual hold and Monday batch.
   * Without `fee` it refreshes an existing line (the Stripe fee may arrive later).
   */
  async upsertLedgerForLateCancellationFee(
    booking: BookingRequest,
    fee?: { subtotalCents: number; taxCents: number; totalCents: number; capturedAt: Date },
  ): Promise<WelperPayoutLedger | null> {
    const existing = await this.ledgerRepo.findOne({ where: { bookingId: booking.id } });
    if (existing?.status === WelperPayoutLedgerStatus.TRANSFERRED) return existing;
    const amounts =
      fee ??
      (existing
        ? {
            subtotalCents: existing.customerSubtotalCents,
            taxCents: existing.customerTaxCents,
            totalCents: existing.customerTotalCents,
            capturedAt: existing.paymentReleasedAt,
          }
        : null);
    if (!amounts) return null;

    const { totalFeeCents, allSynced } = await this.syncStripeFeesForBooking(booking.id);
    const welperGrossCents = computeWelperGrossCentsFromCustomerSubtotal(amounts.subtotalCents);
    const welperRefundCents = existing?.welperRefundCents ?? 0;
    const welperNetCents = Math.max(0, welperGrossCents - welperRefundCents);
    const keepsStatus =
      existing?.status === WelperPayoutLedgerStatus.PENDING ||
      existing?.status === WelperPayoutLedgerStatus.SCHEDULED ||
      existing?.status === WelperPayoutLedgerStatus.FAILED;

    const payload: Partial<WelperPayoutLedger> = {
      bookingId: booking.id,
      welperId: booking.welperId,
      customerId: booking.customerId,
      paymentReleasedAt: amounts.capturedAt,
      customerSubtotalCents: amounts.subtotalCents,
      originalSubtotalCents: amounts.subtotalCents,
      discountCents: 0,
      customerTaxCents: amounts.taxCents,
      customerTotalCents: amounts.totalCents,
      welperGrossCents,
      welperRefundCents,
      welperNetCents,
      platformGrossCents: amounts.subtotalCents - welperGrossCents,
      stripeFeeCents: allSynced ? totalFeeCents : null,
      status:
        !allSynced || welperNetCents <= 0
          ? WelperPayoutLedgerStatus.EXCLUDED
          : keepsStatus
            ? existing!.status
            : WelperPayoutLedgerStatus.PENDING,
      exclusionReason: !allSynced ? STRIPE_FEE_PENDING_REASON : welperNetCents <= 0 ? 'fully_refunded' : null,
    };
    if (payload.status === WelperPayoutLedgerStatus.EXCLUDED) payload.payoutBatchId = null;

    return this.ledgerRepo.save(existing ? Object.assign(existing, payload) : this.ledgerRepo.create(payload));
  }

  async excludeForDispute(bookingId: string, manager?: EntityManager): Promise<string | null> {
    const repo = manager ? manager.getRepository(WelperPayoutLedger) : this.ledgerRepo;
    const row = manager
      ? await repo
          .createQueryBuilder('ledger')
          .setLock('pessimistic_write')
          .where('ledger.booking_id = :bookingId', { bookingId })
          .getOne()
      : await repo.findOne({ where: { bookingId } });
    if (!row || row.status === WelperPayoutLedgerStatus.TRANSFERRED) return null;
    const batchId = row.status === WelperPayoutLedgerStatus.SCHEDULED ? row.payoutBatchId : null;
    if (row.status === WelperPayoutLedgerStatus.SCHEDULED && row.payoutBatchId) {
      row.payoutBatchId = null;
    }
    row.status = WelperPayoutLedgerStatus.EXCLUDED;
    row.exclusionReason = 'dispute_open';
    await repo.save(row);
    if (batchId && !manager) {
      await this.recalculateBatchTotals(batchId);
    }
    return batchId;
  }

  async restoreAfterDisputeResolved(bookingId: string): Promise<void> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
    });
    if (!booking || booking.status === BookingRequestStatus.DISPUTED) return;
    const row = await this.ledgerRepo.findOne({ where: { bookingId } });
    if (!row || row.status !== WelperPayoutLedgerStatus.EXCLUDED) return;
    if (row.exclusionReason !== 'dispute_open') return;
    if (row.welperNetCents <= 0) return;
    row.status = WelperPayoutLedgerStatus.PENDING;
    row.exclusionReason = null;
    await this.ledgerRepo.save(row);
  }

  /** Apply incremental customer refund to welper ledger share. */
  async applyRefundDelta(bookingId: string, refundDeltaCents: number, manager: EntityManager): Promise<void> {
    if (refundDeltaCents <= 0) return;
    const ledger = manager.getRepository(WelperPayoutLedger);
    const row = await ledger.findOne({ where: { bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!row) return;
    if (row.status === WelperPayoutLedgerStatus.TRANSFERRED) {
      this.logger.warn(`Refund after transfer for booking ${bookingId}; manual ops required`);
      return;
    }

    if (row.discountCents > 0) {
      const payments = await manager.getRepository(BookingPayment).find({ where: { bookingId } });
      const refunded = payments.reduce((sum, payment) => sum + (payment.refundedAmountCents ?? 0), 0);
      row.welperRefundCents = Math.max(row.welperRefundCents ?? 0,
        promoWelperRefundCents(row.welperGrossCents, refunded, row.customerTotalCents));
    } else {
      const share = computeWelperRefundShareCents(refundDeltaCents, row.customerSubtotalCents, row.customerTotalCents);
      row.welperRefundCents = Math.min(row.welperGrossCents, (row.welperRefundCents ?? 0) + share);
    }
    row.welperNetCents = Math.max(0, row.welperGrossCents - row.welperRefundCents);

    const batchId = row.payoutBatchId;
    if (row.welperNetCents <= 0) {
      row.status = WelperPayoutLedgerStatus.EXCLUDED;
      row.exclusionReason = 'fully_refunded';
      row.payoutBatchId = null;
    } else if (row.status === WelperPayoutLedgerStatus.SCHEDULED) {
      row.status = WelperPayoutLedgerStatus.PENDING;
      row.payoutBatchId = null;
    }

    await ledger.save(row);
    if (batchId) await this.recalculateBatchTotals(batchId, manager);
  }

  /** Recomputes the Welper's refund share after a counted refund failed. Call after the payment total is lowered. */
  async restoreRefund(bookingId: string, manager: EntityManager): Promise<void> {
    const ledger = manager.getRepository(WelperPayoutLedger);
    const row = await ledger.findOne({ where: { bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!row) return;
    if (row.status === WelperPayoutLedgerStatus.TRANSFERRED) {
      // applyRefundDelta left a transferred line untouched, so there is nothing to undo.
      this.logger.warn(`Refund failed after transfer for booking ${bookingId}; manual ops required`);
      return;
    }
    const payments = await manager.getRepository(BookingPayment).find({ where: { bookingId } });
    const refunded = payments.reduce((sum, payment) => sum + (payment.refundedAmountCents ?? 0), 0);
    const share = row.discountCents > 0
      ? promoWelperRefundCents(row.welperGrossCents, refunded, row.customerTotalCents)
      : computeWelperRefundShareCents(refunded, row.customerSubtotalCents, row.customerTotalCents);
    const welperRefundCents = Math.min(row.welperGrossCents, Math.max(0, share));
    if (welperRefundCents >= (row.welperRefundCents ?? 0)) return;
    row.welperRefundCents = welperRefundCents;
    row.welperNetCents = Math.max(0, row.welperGrossCents - welperRefundCents);

    const batchId = row.payoutBatchId;
    if (row.status === WelperPayoutLedgerStatus.EXCLUDED && row.exclusionReason === 'fully_refunded') {
      row.status = WelperPayoutLedgerStatus.PENDING;
      row.exclusionReason = null;
    } else if (row.status === WelperPayoutLedgerStatus.SCHEDULED) {
      // The amount changed: the line goes back to the next batch, like a refund does.
      row.status = WelperPayoutLedgerStatus.PENDING;
      row.payoutBatchId = null;
    }
    await ledger.save(row);
    if (batchId) await this.recalculateBatchTotals(batchId, manager);
  }

  async releaseScheduledLinesFromBatch(batchId: string): Promise<void> {
    await this.ledgerRepo.update(
      { payoutBatchId: batchId, status: WelperPayoutLedgerStatus.SCHEDULED },
      { status: WelperPayoutLedgerStatus.PENDING, payoutBatchId: null },
    );
  }

  async refreshPendingStripeFees(limit = 100): Promise<{ scanned: number; recovered: number; stillPending: number }> {
    const rows = await this.ledgerRepo.find({
      where: {
        status: WelperPayoutLedgerStatus.EXCLUDED,
        exclusionReason: STRIPE_FEE_PENDING_REASON,
      },
      order: { updatedAt: 'ASC' },
      take: Math.min(Math.max(limit, 1), 200),
    });

    let recovered = 0;
    for (const row of rows) {
      const refreshed = await this.createLedgerForPaymentReleased(row.bookingId);
      if (refreshed?.status === WelperPayoutLedgerStatus.PENDING && refreshed.exclusionReason == null) {
        recovered += 1;
      }
    }

    return {
      scanned: rows.length,
      recovered,
      stillPending: rows.length - recovered,
    };
  }

  async findById(id: string): Promise<WelperPayoutLedger> {
    const row = await this.ledgerRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Payout ledger row not found');
    return row;
  }
}
