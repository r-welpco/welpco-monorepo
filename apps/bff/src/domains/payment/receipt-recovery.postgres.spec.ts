import { randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { PaymentService } from "./payment.service";
import { WelperPayoutLedgerService } from "./welper-payout-ledger.service";
import {
  BookingRequest,
  BookingRequestStatus,
} from "../booking/entities/booking-request.entity";
import { BookingServiceReceipt } from "../booking/entities/booking-service-receipt.entity";
import {
  BookingPayment,
  BookingPaymentKind,
  BookingPaymentRecordStatus,
} from "./entities/booking-payment.entity";
import { WelperPayoutLedger } from "./entities/welper-payout-ledger.entity";
import { PayoutBatch } from "./entities/payout-batch.entity";
import { PromoCode, PromoRedemption } from "../promotions/promo.entities";
import { PromotionsService } from "../promotions/promotions.service";
import type Stripe from "stripe";

// Real PostgreSQL locks/rollbacks, mocked Stripe only. Dedicated disposable DB required.
const url = process.env.PROMO_TEST_DATABASE_URL;
(url ? describe : describe.skip)(
  "receipt recovery PostgreSQL integration",
  () => {
    const schema = `receipt_recovery_${randomUUID().replace(/-/g, "")}`;
    let db: DataSource;
    beforeAll(async () => {
      db = await new DataSource({
        type: "postgres",
        url,
        schema,
        extra: { options: `-c search_path=${schema},public` },
        synchronize: false,
        entities: [
          BookingRequest,
          BookingServiceReceipt,
          BookingPayment,
          WelperPayoutLedger,
          PayoutBatch,
          PromoCode,
          PromoRedemption,
        ],
      }).initialize();
      await db.query(`CREATE SCHEMA ${schema}`);
      await db.synchronize();
    });
    afterAll(async () => {
      if (db?.isInitialized) {
        await db.query(`DROP SCHEMA ${schema} CASCADE`);
        await db.destroy();
      }
    });

    async function fixture() {
      const promos = new PromotionsService(db);
      const promo = await promos.create({
        code: `SAVE-${randomUUID().slice(0, 8).toUpperCase()}`,
        percentage: 40,
        usageType: "once_per_customer",
        active: true,
      });
      const booking = await db
        .getRepository(BookingRequest)
        .save({
          customerId: randomUUID(),
          welperId: randomUUID(),
          serviceOfferingId: randomUUID(),
          status: BookingRequestStatus.COMPLETED,
          hourlyRate: 25,
          promo: {
            id: promo.id,
            code: promo.code,
            percentage: 40,
            revision: promo.revision,
            usageType: promo.usageType,
          },
        });
      const receipt = await db
        .getRepository(BookingServiceReceipt)
        .save({
          bookingId: booking.id,
          billingCheckInAt: new Date("2026-10-13T12:00:00Z"),
          billingCheckOutAt: new Date("2026-10-13T13:00:00Z"),
          hourlyRate: "25.00",
          originalSubtotalCents: 2500,
          discountCents: 1000,
          subtotalCents: 1500,
          totalCents: 1500,
          confirmedAt: new Date(),
          stripeTaxTransactionStatus: "succeeded",
        });
      await promos.reserve(
        db.manager,
        booking.id,
        booking.customerId,
        booking.promo!,
      );
      const holdId = `pi_hold_${booking.id}`;
      await db
        .getRepository(BookingPayment)
        .save({
          bookingId: booking.id,
          customerId: booking.customerId,
          welperId: booking.welperId,
          stripePaymentIntentId: holdId,
          amountCents: 1000,
          paymentKind: BookingPaymentKind.HOLD,
          status: BookingPaymentRecordStatus.AUTHORIZED,
        });
      const intents = new Map<string, Partial<Stripe.PaymentIntent>>([
        [
          holdId,
          {
            id: holdId,
            status: "requires_capture",
            amount: 1000,
            amount_received: 0,
          },
        ],
      ]);
      const keys = new Map<string, string>();
      let loseCaptureResponse = false;
      const calls = { capture: 0, create: 0, confirm: 0 };
      const stripe = {
        paymentIntents: {
          retrieve: async (id: string) => ({ ...intents.get(id) }),
          create: async (
            params: Stripe.PaymentIntentCreateParams,
            options: Stripe.RequestOptions,
          ) => {
            const known = keys.get(options.idempotencyKey!);
            if (known) return { ...intents.get(known) };
            calls.create++;
            const pi = {
              id: `pi_delta_${randomUUID()}`,
              amount: params.amount,
              status: "requires_confirmation" as const,
            };
            keys.set(options.idempotencyKey!, pi.id);
            intents.set(pi.id, pi);
            return { ...pi };
          },
          capture: async (
            id: string,
            params: Stripe.PaymentIntentCaptureParams,
          ) => {
            calls.capture++;
            await new Promise((resolve) => setTimeout(resolve, 20));
            const pi = intents.get(id)!;
            if (pi.status === "succeeded") throw new Error("duplicate capture");
            pi.status = "succeeded";
            pi.amount_received = params.amount_to_capture!;
            if (loseCaptureResponse) {
              loseCaptureResponse = false;
              throw new Error("lost capture response");
            }
            return { ...pi };
          },
          confirm: async (id: string) => {
            calls.confirm++;
            const pi = intents.get(id)!;
            pi.status = "succeeded";
            pi.amount_received = pi.amount;
            return { ...pi };
          },
        },
      };
      const ledger = Object.create(WelperPayoutLedgerService.prototype);
      Object.assign(ledger, {
        ledgerRepo: db.getRepository(WelperPayoutLedger),
        bookingPaymentRepo: db.getRepository(BookingPayment),
      });
      const payment = Object.create(PaymentService.prototype) as PaymentService;
      Object.assign(payment, {
        stripe,
        dataSource: db,
        bookingRepo: db.getRepository(BookingRequest),
        bookingPaymentRepo: db.getRepository(BookingPayment),
        promotionsService: promos,
        welperPayoutLedgerService: ledger,
        stripeOperationsService: { ensureTaxTransaction: async () => true },
        ensureStripeCustomer: async () => ({
          stripeCustomerId: "cus_test",
          stripeDefaultPaymentMethodId: "pm_test",
        }),
        syncCapturedPaymentStripeFees: async () => {},
        emitRefundIssued: jest.fn(),
        emitPaymentCaptured: async () => {},
        emitBookingPaymentReleased: async () => {},
        emitWelperPayoutQueued: async () => {},
      });
      return {
        booking,
        receipt,
        holdId,
        ledger,
        calls,
        payment,
        loseResponse: () => {
          loseCaptureResponse = true;
        },
        params: {
          bookingId: booking.id,
          customerId: booking.customerId,
          welperId: booking.welperId,
          receiptId: receipt.id,
          receiptTotalCents: receipt.totalCents,
        },
      };
    }

    it("serializes simultaneous receipt retries and charges exactly once", async () => {
      const { payment, params, calls, booking } = await fixture();
      await Promise.all([
        payment.captureForServiceReceipt(params),
        payment.captureForServiceReceipt(params),
      ]);
      expect(calls).toEqual({ capture: 1, create: 1, confirm: 1 });
      const rows = await db
        .getRepository(BookingPayment)
        .findBy({ bookingId: booking.id });
      expect(rows).toHaveLength(2);
      expect(
        rows.reduce((sum, row) => sum + (row.capturedAmountCents ?? 0), 0),
      ).toBe(1500);
      expect(
        (
          await db
            .getRepository(PromoRedemption)
            .findOneByOrFail({ bookingId: booking.id })
        ).state,
      ).toBe("redeemed");
      expect(
        await db
          .getRepository(WelperPayoutLedger)
          .countBy({ bookingId: booking.id }),
      ).toBe(1);
    });

    it("rolls the refund and ledger back together, then applies concurrent retries once", async () => {
      const { payment, params, ledger, holdId, booking } = await fixture();
      await payment.captureForServiceReceipt(params);
      const charge = { payment_intent: holdId, amount_refunded: 300 } as Stripe.Charge;
      const sync = () => payment.syncBookingPaymentFromStripeCharge(charge);
      const readPayment = () => db.getRepository(BookingPayment).findOneByOrFail({ stripePaymentIntentId: holdId });
      const readLine = () => db.getRepository(WelperPayoutLedger).findOneByOrFail({ bookingId: booking.id });
      const write = jest.spyOn(ledger, "applyRefundDelta");
      write.mockImplementationOnce(async () => { throw new Error("interrupted"); });
      await expect(sync()).rejects.toThrow("interrupted");
      expect((await readPayment()).refundedAmountCents).toBeNull();
      expect((await readLine()).welperRefundCents).toBe(0);
      await Promise.all([sync(), sync()]);
      expect((await readPayment()).refundedAmountCents).toBe(300);
      expect((await readLine()).welperRefundCents).toBe(400);
      expect(write).toHaveBeenCalledTimes(2);
    });

    it("cannot overwrite a capture committed during webhook processing", async () => {
      const { payment, booking, holdId } = await fixture();
      const rows = db.getRepository(BookingPayment);
      const where = { stripePaymentIntentId: holdId };
      Object.assign(payment, {
        authorizationMetadata: async () => {
          await rows.update(where, { status: BookingPaymentRecordStatus.CAPTURED, capturedAt: new Date() });
          return {};
        },
      });
      await payment.syncPaymentIntentFromWebhook({ id: holdId, status: "requires_capture" } as Stripe.PaymentIntent);
      expect((await rows.findOneByOrFail(where)).status).toBe(BookingPaymentRecordStatus.CAPTURED);
      expect((await db.getRepository(BookingRequest).findOneByOrFail({ id: booking.id })).paymentAuthorizationStatus).toBeNull();
    });

    it("recovers a rolled-back capture transaction using the same Stripe intent and saved receipt", async () => {
      const { payment, params, calls, receipt, loseResponse } = await fixture();
      loseResponse();
      await expect(payment.captureForServiceReceipt(params)).rejects.toThrow(
        "lost capture response",
      );
      expect(
        await db
          .getRepository(BookingPayment)
          .countBy({ bookingId: params.bookingId }),
      ).toBe(1);
      await payment.captureForServiceReceipt(params);
      expect(calls).toEqual({ capture: 1, create: 1, confirm: 1 });
      const saved = await db
        .getRepository(BookingServiceReceipt)
        .findOneByOrFail({ id: receipt.id });
      expect(saved).toMatchObject({
        originalSubtotalCents: 2500,
        discountCents: 1000,
        totalCents: 1500,
      });
    });

    it("does not settle while disputed and incorporates early refunds when completion resumes", async () => {
      const { booking, payment, holdId } = await fixture();
      await db
        .getRepository(BookingRequest)
        .update(booking.id, { status: BookingRequestStatus.DISPUTED });
      await db
        .getRepository(BookingPayment)
        .update(
          { stripePaymentIntentId: holdId },
          {
            status: BookingPaymentRecordStatus.CAPTURED,
            capturedAt: new Date(),
            capturedAmountCents: 1000,
            refundedAmountCents: 1000,
          },
        );
      await db
        .getRepository(BookingPayment)
        .save({
          bookingId: booking.id,
          customerId: booking.customerId,
          welperId: booking.welperId,
          stripePaymentIntentId: `pi_extra_${booking.id}`,
          amountCents: 500,
          paymentKind: BookingPaymentKind.DELTA_RECEIPT,
          status: BookingPaymentRecordStatus.CAPTURED,
          capturedAt: new Date(),
          capturedAmountCents: 500,
          refundedAmountCents: 500,
        });
      await payment.tryCompletePaymentReleasedForBooking(booking.id);
      expect(
        await db
          .getRepository(WelperPayoutLedger)
          .countBy({ bookingId: booking.id }),
      ).toBe(0);
      expect(
        (
          await db
            .getRepository(PromoRedemption)
            .findOneByOrFail({ bookingId: booking.id })
        ).state,
      ).toBe("reserved");
      await db
        .getRepository(BookingRequest)
        .update(booking.id, { status: BookingRequestStatus.COMPLETED });
      await payment.tryCompletePaymentReleasedForBooking(booking.id);
      const line = await db
        .getRepository(WelperPayoutLedger)
        .findOneByOrFail({ bookingId: booking.id });
      expect(line).toMatchObject({
        welperGrossCents: 2000,
        welperRefundCents: 2000,
        welperNetCents: 0,
        status: "excluded",
      });
      await db.transaction((manager) =>
        new PromotionsService(db).transition(manager, booking.id, "released"),
      );
      expect(
        (
          await db
            .getRepository(PromoRedemption)
            .findOneByOrFail({ bookingId: booking.id })
        ).state,
      ).toBe("redeemed");
    });
  },
);
