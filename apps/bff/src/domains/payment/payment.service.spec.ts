import { Test, TestingModule } from '@nestjs/testing';
import { PromotionsService } from '../promotions/promotions.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { PaymentService } from './payment.service';
import { BookingPayment, BookingPaymentKind, BookingPaymentRecordStatus } from './entities/booking-payment.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';
import { ApplicationSettingsService } from './application-settings.service';
import { BookingTaxService } from './booking-tax.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import { WelperPayoutLedgerService } from './welper-payout-ledger.service';
import { StripeOperationsService } from './stripe-operations.service';
import type Stripe from 'stripe';

describe('PaymentService', () => {
  let service: PaymentService;

  const mockBookingRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  const mockBookingPaymentRepo = {
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockReceiptRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    update: jest.fn(),
  };

  const mockUserRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
  };

  const mockDataSource = {
    manager: { transaction: jest.fn() },
    transaction: jest.fn(),
    getRepository: jest.fn(() => mockReceiptRepo),
  };

  const mockConfig = {
    get: jest.fn((key: string) => (key === 'STRIPE_SECRET_KEY' ? 'sk_test_x' : undefined)),
  };

  const mockApplicationSettings = {
    getPaymentCaptureDelayMinutes: jest.fn().mockResolvedValue(30),
  };

  const mockBookingTaxService = {
    quoteAuthorizationHold: jest.fn().mockResolvedValue({
      subtotalCents: 5000,
      taxCents: 650,
      totalCents: 5650,
      taxRateBps: 1300,
      stripeTaxCalculationId: 'taxcalc_test',
    }),
  };

  const mockCustomerProfile = {
    refreshProfileCompletionFromPayment: jest.fn().mockResolvedValue(undefined),
  };

  // NOTIFICATIONS-001 (Day 16 dispatch 2): payment captures, failures, and
  // refunds emit notifications to customer and welper.
  const mockNotificationService = {
    emitForUser: jest.fn().mockResolvedValue(null),
    send: jest.fn().mockResolvedValue(null),
    resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
  };

  const mockWelperPayoutLedger = {
    createLedgerForPaymentReleased: jest.fn().mockResolvedValue(null),
    upsertLedgerForReleasedBooking: jest.fn().mockResolvedValue(null),
    applyRefundDelta: jest.fn().mockResolvedValue(undefined),
    syncStripeFeesForBooking: jest.fn().mockResolvedValue({ totalFeeCents: 0, allSynced: true }),
    upsertLedgerForLateCancellationFee: jest.fn().mockResolvedValue(null),
  };
  const mockStripeOperations = {
    ensureTaxTransaction: jest.fn().mockResolvedValue(true),
    retryPendingTaxTransactions: jest.fn().mockResolvedValue({ scanned: 0, recovered: 0 }),
    reconcileBookingRefunds: jest.fn().mockResolvedValue(undefined),
    syncRefund: jest.fn().mockResolvedValue(null),
    syncChargeRefunds: jest.fn().mockResolvedValue(undefined),
    getRefundDecisionSnapshot: jest.fn(),
    getRecoveryTaskForResolution: jest.fn().mockResolvedValue(null),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockReceiptRepo.findOne.mockResolvedValue({
      bookingId: 'b1',
      subtotalCents: 885,
      taxCents: 115,
      totalCents: 1000,
      currency: 'cad',
    });
    mockWelperPayoutLedger.upsertLedgerForReleasedBooking.mockResolvedValue({
      welperNetCents: 708,
    });
    mockDataSource.transaction.mockImplementation(async (fn: (m: unknown) => Promise<unknown>) => {
      const bookingQb = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn(() => mockBookingRepo.findOne()),
      };
      const receiptQb = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn(() => mockReceiptRepo.findOne()),
      };
      const paymentQb = {
        setLock: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn(() => mockBookingPaymentRepo.find()),
      };
      return fn({
        getRepository: (entity: unknown) => {
          if (entity === BookingRequest) {
            return {
              createQueryBuilder: jest.fn(() => bookingQb),
              save: mockBookingRepo.save,
            };
          }
          if (entity === BookingServiceReceipt) {
            return { createQueryBuilder: jest.fn(() => receiptQb), findOne: mockReceiptRepo.findOne };
          }
          if (entity === BookingPayment) {
            return { ...mockBookingPaymentRepo, createQueryBuilder: jest.fn(() => paymentQb) };
          }
          return {};
        },
      });
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentService,
        { provide: PromotionsService, useValue: { transition: jest.fn() } },
        { provide: ConfigService, useValue: mockConfig },
        { provide: DataSource, useValue: mockDataSource },
        {
          provide: getRepositoryToken(BookingPayment),
          useValue: mockBookingPaymentRepo,
        },
        { provide: getRepositoryToken(UserAccount), useValue: mockUserRepo },
        {
          provide: getRepositoryToken(BookingRequest),
          useValue: mockBookingRepo,
        },
        {
          provide: ApplicationSettingsService,
          useValue: mockApplicationSettings,
        },
        { provide: BookingTaxService, useValue: mockBookingTaxService },
        { provide: CustomerProfileService, useValue: mockCustomerProfile },
        { provide: NotificationService, useValue: mockNotificationService },
        {
          provide: WelperPayoutLedgerService,
          useValue: mockWelperPayoutLedger,
        },
        { provide: StripeOperationsService, useValue: mockStripeOperations },
      ],
    }).compile();

    service = module.get(PaymentService);
  });

  describe('read-only authorization check for a time change', () => {
    const hold = {
      bookingId: 'booking', customerId: 'customer', welperId: 'welper', stripeChargeId: 'ch_test',
      stripePaymentIntentId: 'pi_test', currency: 'cad', amountCents: 5650,
      authorizationExpiresAt: new Date(1900000000000),
    } as BookingPayment;
    const live = {
      id: 'pi_test', status: 'requires_capture', capture_method: 'manual', customer: 'cus_test',
      amount: 5650, amount_capturable: 5650, amount_received: 0, currency: 'cad',
      metadata: { bookingId: 'booking', customerId: 'customer', welperId: 'welper' },
      latest_charge: { id: 'ch_test', payment_method_details: { card: { capture_before: 1900000000 } } },
    };
    const retrieve = jest.fn();
    beforeEach(() => {
      mockUserRepo.findOne.mockResolvedValueOnce({ stripeCustomerId: 'cus_test' });
      (service as unknown as { stripe: unknown }).stripe = { paymentIntents: { retrieve } };
    });

    it('only reads the existing Stripe intent with its charge', async () => {
      retrieve.mockResolvedValueOnce(live);
      await expect(service.verifyRescheduleHold(hold)).resolves.toBeUndefined();
      expect(retrieve).toHaveBeenCalledWith('pi_test', { expand: ['latest_charge'] });
      expect(mockBookingPaymentRepo.save).not.toHaveBeenCalled();
    });

    it.each([
      { status: 'succeeded' }, { status: 'canceled' }, { status: 'processing' }, { status: 'requires_action' },
      { amount_capturable: 5600 }, { amount_received: 1 }, { currency: 'usd' }, { customer: 'cus_other' },
      { metadata: { ...live.metadata, bookingId: 'other' } }, { latest_charge: { id: 'ch_test' } },
      { latest_charge: { ...live.latest_charge, id: 'ch_other' } },
    ])('blocks a changed or unverified intent %j', async patch => {
      retrieve.mockResolvedValueOnce({ ...live, ...patch });
      await expect(service.verifyRescheduleHold(hold)).rejects.toMatchObject({ status: 409 });
    });

    it('reports a transient Stripe outage without touching the hold', async () => {
      retrieve.mockRejectedValueOnce(new Error('timeout'));
      await expect(service.verifyRescheduleHold(hold)).rejects.toMatchObject({ status: 503 });
      expect(mockBookingPaymentRepo.save).not.toHaveBeenCalled();
    });
  });

  /**
   * The webhook claim transaction: `claimed` says whether this delivery got the
   * event id row. Returns what happened to the transaction.
   */
  function mockWebhookClaim(claimed = true) {
    const outcome = { committed: false, rolledBack: false, queries: [] as string[] };
    mockDataSource.transaction.mockImplementation(async (fn: (m: unknown) => Promise<unknown>) => {
      const manager = {
        query: jest.fn(async (sql: string) => {
          outcome.queries.push(sql);
          return sql.includes('INSERT INTO processed_webhook_events') && claimed ? [{ event_id: 'evt' }] : [];
        }),
      };
      try {
        const result = await fn(manager);
        outcome.committed = true;
        return result;
      } catch (err) {
        outcome.rolledBack = true;
        throw err;
      }
    });
    return outcome;
  }

  it.each([0, 400, 2500])('reports %i refunded cents across captured payments', async (refund) => {
    const charge = { status: BookingPaymentRecordStatus.CAPTURED, currency: 'cad' };
    mockBookingPaymentRepo.find.mockResolvedValueOnce([
      { ...charge, paymentKind: BookingPaymentKind.HOLD, amountCents: 3000, capturedAmountCents: 2000,
        refundedAmountCents: Math.min(refund, 2000) },
      { ...charge, paymentKind: BookingPaymentKind.DELTA_RECEIPT, amountCents: 500,
        refundedAmountCents: Math.max(0, refund - 2000) },
      { paymentKind: BookingPaymentKind.HOLD, status: BookingPaymentRecordStatus.CANCELED, amountCents: 3000 },
    ]);
    const summary = await service.getBookingPaymentSummary('booking');
    expect(summary?.phase).toBe('captured');
    expect(summary?.refundSummary).toEqual(refund ? {
      capturedCents: 2500, refundedCents: refund, netPaidCents: 2500 - refund, currency: 'cad',
    } : undefined);
  });

  describe('payment recovery', () => {
    function capturedHold() {
      return {
        bookingId: 'b1', stripePaymentIntentId: 'pi_hold', paymentKind: BookingPaymentKind.HOLD,
        status: BookingPaymentRecordStatus.CAPTURED, capturedAt: new Date(), capturedAmountCents: 800,
        stripeFeeCents: 50, stripeBalanceTransactionId: 'txn_hold',
      };
    }

    async function settleWithBalance(balance: number) {
      const booking = { id: 'b1', status: BookingRequestStatus.COMPLETED };
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingPaymentRepo.find.mockResolvedValue([
        capturedHold(),
        { ...capturedHold(), paymentKind: BookingPaymentKind.DELTA_RECEIPT, stripePaymentIntentId: 'pi_delta',
          capturedAmountCents: balance },
      ]);
      await service.tryCompletePaymentReleasedForBooking(booking.id);
      return booking.status;
    }

    it('leaves a receipt one cent short unpaid even when every payment succeeded', async () => {
      expect(await settleWithBalance(199)).toBe(BookingRequestStatus.COMPLETED);
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).not.toHaveBeenCalled();
    });

    it('releases the receipt when the hold and balance match the total', async () => {
      expect(await settleWithBalance(200)).toBe(BookingRequestStatus.PAYMENT_RELEASED);
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).toHaveBeenCalledTimes(1);
    });

    function refundFixture() {
      let saved = capturedHold();
      mockBookingPaymentRepo.findOne.mockImplementation(async () => ({ ...saved }));
      mockDataSource.manager.transaction.mockImplementation(async work => {
        const current = { ...saved };
        const result = await work({
          getRepository: () => ({ findOneOrFail: async () => current, save: async () => current }),
        });
        saved = current;
        return result;
      });
    }

    const refund = (cents: number) => service.syncBookingPaymentFromStripeCharge({
      payment_intent: 'pi_hold', amount: 800, amount_refunded: cents,
    } as Stripe.Charge);

    it('applies only the increase when partial refund notifications repeat', async () => {
      refundFixture();
      for (const cents of [100, 100, 300, 100, 300]) await refund(cents);
      expect(mockWelperPayoutLedger.applyRefundDelta.mock.calls.map(([, amount]) => amount)).toEqual([100, 200]);
    });

    it('holds an excess capture for review', async () => {
      expect(await settleWithBalance(201)).toBe(BookingRequestStatus.COMPLETED);
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).not.toHaveBeenCalled();
    });

    it('keeps a captured hold captured after a delayed authorization event', async () => {
      const row = capturedHold();
      mockBookingPaymentRepo.findOne.mockResolvedValue(row);
      mockBookingRepo.findOne.mockResolvedValue({ id: 'b1', status: BookingRequestStatus.PAYMENT_RELEASED });
      await service.syncPaymentIntentFromWebhook({ id: 'pi_hold', status: 'requires_capture' } as Stripe.PaymentIntent);
      expect(row.status).toBe(BookingPaymentRecordStatus.CAPTURED);
      expect(mockBookingPaymentRepo.update).not.toHaveBeenCalled();
      expect(mockBookingRepo.update).not.toHaveBeenCalled();
    });

    it('ignores a delayed failure notification for a captured payment', async () => {
      mockWebhookClaim();
      mockBookingPaymentRepo.findOne.mockResolvedValue(capturedHold());
      await service.processWebhookEvent({
        id: 'evt_late_failure', type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_hold', status: 'requires_payment_method' } },
      } as Stripe.Event);
      expect(mockBookingPaymentRepo.update).not.toHaveBeenCalled();
      expect(mockBookingPaymentRepo.save).not.toHaveBeenCalled();
      expect(mockNotificationService.emitForUser).not.toHaveBeenCalled();
    });

    it('recovers the ledger adjustment on retry after an interrupted refund', async () => {
      refundFixture();
      mockWelperPayoutLedger.applyRefundDelta.mockRejectedValueOnce(new Error('ledger unavailable'));
      await expect(refund(200)).rejects.toThrow('ledger unavailable');
      await refund(200);
      expect(mockWelperPayoutLedger.applyRefundDelta.mock.calls.map(([, amount]) => amount)).toEqual([200, 200]);
      expect(mockNotificationService.emitForUser).toHaveBeenCalledTimes(1);
    });

    it('does not confirm a cancelled hold after a Stripe timeout', async () => {
      const row = { ...capturedHold(), status: BookingPaymentRecordStatus.AUTHORIZED, capturedAt: null,
        capturedAmountCents: null };
      mockBookingPaymentRepo.find.mockResolvedValue([row]);
      mockBookingRepo.findOne.mockResolvedValue({ id: 'b1', status: BookingRequestStatus.CANCELLED });
      const cancel = jest.fn().mockRejectedValue(new Error('timeout'));
      const retrieve = jest.fn().mockResolvedValue({ status: 'requires_capture' });
      Object.assign(service, { stripe: { paymentIntents: { cancel, retrieve } } });
      await service.onBookingCanceled('b1', { chargeLateCancellationFee: false });
      expect(retrieve).toHaveBeenCalledWith('pi_hold');
      expect(row.status).toBe(BookingPaymentRecordStatus.AUTHORIZED);
      expect(mockBookingRepo.update).not.toHaveBeenCalled();
      retrieve.mockResolvedValue({ status: 'canceled' });
      await service.onBookingCanceled('b1', { chargeLateCancellationFee: false });
      expect(row.status).toBe(BookingPaymentRecordStatus.CANCELED);
    });
  });

  describe('webhook event claim', () => {
    const paymentIntentEvent = {
      id: 'evt_pi_1',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_1', object: 'payment_intent', status: 'succeeded' } },
    } as unknown as Stripe.Event;

    it('keeps the claim only when the handler finishes', async () => {
      const claim = mockWebhookClaim();
      const sync = jest.spyOn(service, 'syncPaymentIntentFromWebhook').mockImplementation(async () => {
        // The claim is still uncommitted while the handler runs.
        expect(claim.committed).toBe(false);
      });

      await service.processWebhookEvent(paymentIntentEvent);

      expect(sync).toHaveBeenCalledTimes(1);
      expect(claim.committed).toBe(true);
      expect(claim.queries[0]).toMatch(/SET LOCAL lock_timeout/);
      expect(claim.queries[1]).toMatch(/ON CONFLICT \(event_id\) DO NOTHING/);
    });

    it('drops the claim when the handler fails, so the retry runs again', async () => {
      const claim = mockWebhookClaim();
      jest.spyOn(service, 'syncPaymentIntentFromWebhook').mockRejectedValue(new Error('database unavailable'));

      await expect(service.processWebhookEvent(paymentIntentEvent)).rejects.toThrow('database unavailable');

      expect(claim.rolledBack).toBe(true);
      expect(claim.committed).toBe(false);
    });

    it('skips an event another delivery already finished', async () => {
      const claim = mockWebhookClaim(false);
      const sync = jest.spyOn(service, 'syncPaymentIntentFromWebhook').mockResolvedValue(undefined);

      await service.processWebhookEvent(paymentIntentEvent);

      expect(sync).not.toHaveBeenCalled();
      expect(claim.committed).toBe(true);
    });
  });

  describe('deferred authorization', () => {
    it('schedules authorization 72 hours before a later booking', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-14T12:00:00.000Z'));
      const booking = {
        id: 'later-booking',
        status: BookingRequestStatus.PENDING,
        scheduledDate: '2026-06-21',
        scheduledStartTime: '12:00',
        timezoneOffsetMinutes: 0,
      } as BookingRequest;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (row) => row);

      await expect(service.prepareAuthorizationForAcceptance(booking.id)).resolves.toBe('scheduled');

      expect(booking.paymentAuthorizationStatus).toBe('scheduled');
      expect(mockBookingRepo.update.mock.calls[0][1]).not.toHaveProperty('paymentAuthorizationLeaseUntil');
      expect(booking.paymentAuthorizationDueAt?.toISOString()).toBe('2026-06-18T12:00:00.000Z');
      expect(booking.paymentAuthorizationDeadlineAt?.toISOString()).toBe('2026-06-20T12:00:00.000Z');
      jest.useRealTimers();
    });

    it('authorizes immediately when service starts within 72 hours', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-14T12:00:00.000Z'));
      const booking = {
        id: 'near-booking',
        status: BookingRequestStatus.PENDING,
        scheduledDate: '2026-06-17',
        scheduledStartTime: '12:00',
        timezoneOffsetMinutes: 0,
      } as BookingRequest;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (row) => row);
      const authorize = jest.spyOn(service, 'authorizeHoldBeforeWelperAccept').mockResolvedValue(undefined);

      await expect(service.prepareAuthorizationForAcceptance(booking.id)).resolves.toBe('authorized');

      expect(authorize).toHaveBeenCalledWith(booking.id);
      jest.useRealTimers();
    });

    it('releases a reserved promo once without a fee when accepted payment authorization expires', async () => {
      const booking = { id: 'deadline', status: BookingRequestStatus.ACCEPTED, promo: { code: 'SAVE' } };
      const qb = {
        setLock: jest.fn().mockReturnThis(), setOnLocked: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValueOnce(booking).mockResolvedValue(null),
      };
      const manager = { getRepository: () => ({ createQueryBuilder: () => qb, save: async () => booking }) };
      mockDataSource.transaction.mockImplementation(async fn => fn(manager));
      const release = jest.spyOn(service, 'onBookingCanceled').mockResolvedValue({ lateFeeCents: 0 });
      const promotions = (service as unknown as { promotionsService: PromotionsService }).promotionsService;

      await expect(service.cancelExpiredAuthorizationBookings()).resolves.toEqual({ canceled: 1 });
      expect(qb.where).toHaveBeenCalledWith('booking.status = :status', { status: 'accepted' });
      expect(booking).toMatchObject({ status: 'cancelled', cancellationSource: 'payment_authorization_deadline', cancellationFeeCents: 0 });
      expect(promotions.transition).toHaveBeenCalledWith(manager, booking.id, 'released');
      expect(promotions.transition).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledWith(booking.id, { chargeLateCancellationFee: false });
      expect(release).toHaveBeenCalledTimes(1);
    });

    it('claims scheduled work with skip-locked database locking', async () => {
      const setOnLocked = jest.fn().mockReturnThis();
      const save = jest.fn().mockImplementation(async (row) => row);
      let claimed = false;
      mockDataSource.transaction.mockImplementation(async (fn: (manager: unknown) => Promise<unknown>) =>
        fn({
          getRepository: () => ({
            createQueryBuilder: () => ({
              setLock: jest.fn().mockReturnThis(),
              setOnLocked,
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              orderBy: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockImplementation(async () => {
                if (claimed) return null;
                claimed = true;
                return {
                  id: 'scheduled-booking',
                  paymentAuthorizationLeaseUntil: null,
                };
              }),
            }),
            save,
          }),
        }),
      );
      jest.spyOn(service, 'authorizeHoldBeforeWelperAccept').mockResolvedValue(undefined);

      await expect(service.processDeferredAuthorizations(2)).resolves.toEqual({ processed: 1, failed: 0 });

      expect(setOnLocked).toHaveBeenCalledWith('skip_locked');
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'scheduled-booking',
          paymentAuthorizationLeaseUntil: expect.any(Date),
        }),
      );
    });

    it('cancels outstanding authorization work when the booking is cancelled', async () => {
      const booking = {
        id: 'cancelled-booking',
        status: BookingRequestStatus.CANCELLED,
        paymentAuthorizationStatus: 'scheduled',
        paymentAuthorizationLeaseUntil: new Date(),
      } as BookingRequest;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (row) => row);
      mockBookingPaymentRepo.find.mockResolvedValue([]);

      await service.onBookingCanceled(booking.id);

      expect(mockBookingRepo.update).toHaveBeenCalledWith(
        { id: booking.id },
        expect.objectContaining({
          paymentAuthorizationStatus: 'canceled',
          paymentAuthorizationLeaseUntil: null,
        }),
      );
      expect(mockBookingRepo.save).not.toHaveBeenCalled();
    });

    it('reschedules one replacement when Stripe automatically expires the latest hold without capture_before', async () => {
      const row = {
        id: 'payment-1',
        bookingId: 'booking-1',
        stripePaymentIntentId: 'pi_expired',
        paymentKind: BookingPaymentKind.HOLD,
        status: BookingPaymentRecordStatus.AUTHORIZED,
        authorizationExpiresAt: null,
      } as BookingPayment;
      const booking = {
        id: 'booking-1',
        customerId: 'customer-1',
        welperId: 'welper-1',
        status: BookingRequestStatus.ACCEPTED,
        scheduledDate: '2026-06-21',
        scheduledStartTime: '12:00',
        scheduledEndTime: '14:00',
        timezoneOffsetMinutes: 0,
        paymentAuthorizationAttemptCount: 1,
        paymentAuthorizationDeadlineAt: new Date(Date.now() + 60 * 60 * 1000),
      } as BookingRequest;
      mockBookingPaymentRepo.findOne.mockResolvedValue(row);
      mockBookingPaymentRepo.save.mockImplementation(async (value) => value);
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (value) => value);

      await service.syncPaymentIntentFromWebhook({
        id: 'pi_expired',
        status: 'canceled',
        cancellation_reason: 'automatic',
        latest_charge: {
          id: 'ch_expired',
          payment_method_details: {
            card: { brand: 'visa' },
          },
        },
      } as unknown as Stripe.PaymentIntent);

      expect(booking.paymentAuthorizationStatus).toBe('scheduled');
      expect(booking.paymentAuthorizationFailureCode).toBe('authorization_expired');
      expect(booking.paymentAuthorizationDueAt).toBeInstanceOf(Date);
      expect(mockNotificationService.emitForUser).toHaveBeenCalledWith(
        booking.customerId,
        expect.objectContaining({
          metadata: expect.objectContaining({ kind: 'deferred_authorization_failed' }),
        }),
      );
    });

    it('never captures a fee for a payment-deadline cancellation', async () => {
      const booking = {
        id: 'booking-deadline',
        cancellationSource: 'payment_authorization_deadline',
        cancellationFeeCents: 0,
      } as BookingRequest;
      const row = {
        bookingId: booking.id,
        stripePaymentIntentId: 'pi_hold',
        paymentKind: BookingPaymentKind.HOLD,
        status: BookingPaymentRecordStatus.AUTHORIZED,
        capturedAt: null,
      } as BookingPayment;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (value) => value);
      mockBookingPaymentRepo.find.mockResolvedValue([row]);
      mockBookingPaymentRepo.save.mockImplementation(async (value) => value);
      const capture = jest.fn();
      const retrieve = jest.fn();
      const cancel = jest.fn().mockResolvedValue({ status: 'canceled' });
      (service as unknown as { stripe: unknown }).stripe = {
        paymentIntents: { capture, retrieve, cancel },
      };

      await service.onBookingCanceled(booking.id, { chargeLateCancellationFee: false });

      expect(capture).not.toHaveBeenCalled();
      expect(retrieve).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalledWith('pi_hold');
      expect(booking.cancellationFeeCents).toBe(0);
    });

    it('records a late-cancellation fee only after Stripe captures a live hold', async () => {
      const booking = {
        id: 'booking-customer-cancel',
        cancellationSource: 'customer',
        cancellationFeeCents: 0,
        hourlyRate: 50,
      } as BookingRequest;
      const row = {
        bookingId: booking.id,
        stripePaymentIntentId: 'pi_live_hold',
        paymentKind: BookingPaymentKind.HOLD,
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 5650,
        capturedAt: null,
        authorizationExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      } as BookingPayment;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation(async (value) => value);
      mockBookingPaymentRepo.find.mockResolvedValue([row]);
      mockBookingPaymentRepo.save.mockImplementation(async (value) => value);
      const capture = jest.fn().mockResolvedValue({ status: 'succeeded' });
      const retrieve = jest.fn().mockResolvedValue({ status: 'requires_capture' });
      (service as unknown as { stripe: unknown }).stripe = {
        paymentIntents: { capture, retrieve, cancel: jest.fn() },
      };

      const result = await service.onBookingCanceled(booking.id, { chargeLateCancellationFee: true });

      expect(capture).toHaveBeenCalledWith('pi_live_hold', {
        amount_to_capture: 5650,
        hooks: { inputs: { tax: { calculation: 'taxcalc_test' } } },
      });
      expect(row.captureReason).toBe('late_cancellation');
      expect(booking.cancellationFeeCents).toBe(5650);
      expect(result).toEqual({ lateFeeCents: 5650 });
      // The welper is told a share reaches their payout, so the fee gets a payout line.
      expect(mockWelperPayoutLedger.upsertLedgerForLateCancellationFee).toHaveBeenCalledWith(booking, {
        subtotalCents: 5000,
        taxCents: 650,
        totalCents: 5650,
        capturedAt: row.capturedAt,
      });
    });

    describe('late-cancellation fee payout line', () => {
      function lateCancel(holdCents: number, holdStatus = 'requires_capture') {
        const booking = {
          id: 'booking-late-fee',
          cancellationSource: 'customer',
          cancellationFeeCents: 0,
          hourlyRate: 50,
        } as BookingRequest;
        const row = {
          bookingId: booking.id,
          stripePaymentIntentId: 'pi_hold',
          paymentKind: BookingPaymentKind.HOLD,
          status: BookingPaymentRecordStatus.AUTHORIZED,
          amountCents: holdCents,
          capturedAt: null,
          authorizationExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        } as BookingPayment;
        mockBookingRepo.findOne.mockResolvedValue(booking);
        mockBookingRepo.save.mockImplementation(async (value) => value);
        mockBookingPaymentRepo.find.mockResolvedValue([row]);
        mockBookingPaymentRepo.save.mockImplementation(async (value) => value);
        const stripe = {
          paymentIntents: {
            capture: jest.fn().mockResolvedValue({ status: 'succeeded' }),
            retrieve: jest.fn().mockResolvedValue({ status: holdStatus }),
            cancel: jest.fn().mockResolvedValue({ status: 'canceled' }),
          },
        };
        (service as unknown as { stripe: unknown }).stripe = stripe;
        return { booking, row, stripe };
      }

      it('splits a fee capped by a smaller hold in the same proportions', async () => {
        const { booking, stripe } = lateCancel(2825);
        booking.holdStripeTaxCalculationId = 'taxcalc_hold';

        await service.onBookingCanceled(booking.id, { chargeLateCancellationFee: true });

        expect(stripe.paymentIntents.capture).toHaveBeenCalledWith('pi_hold', {
          amount_to_capture: 2825,
          hooks: { inputs: { tax: { calculation: 'taxcalc_hold' } } },
        });
        expect(mockWelperPayoutLedger.upsertLedgerForLateCancellationFee).toHaveBeenCalledWith(
          booking,
          expect.objectContaining({ subtotalCents: 2500, taxCents: 325, totalCents: 2825 }),
        );
      });

      it('creates no line and reports no fee when the capture fails', async () => {
        const { booking, row, stripe } = lateCancel(5650, 'canceled');

        const result = await service.onBookingCanceled(booking.id, { chargeLateCancellationFee: true });

        expect(result).toEqual({ lateFeeCents: 0 });
        expect(stripe.paymentIntents.capture).not.toHaveBeenCalled();
        expect(mockWelperPayoutLedger.upsertLedgerForLateCancellationFee).not.toHaveBeenCalled();
        expect(row.status).toBe(BookingPaymentRecordStatus.CANCELED);
        expect(booking.cancellationFeeCents).toBe(0);
      });

      it('creates no line when no fee is due', async () => {
        const { booking } = lateCancel(5650);

        const result = await service.onBookingCanceled(booking.id, { chargeLateCancellationFee: false });

        expect(result).toEqual({ lateFeeCents: 0 });
        expect(mockWelperPayoutLedger.upsertLedgerForLateCancellationFee).not.toHaveBeenCalled();
      });

      it('keeps the cancellation and the captured fee when the line cannot be written', async () => {
        const { booking } = lateCancel(5650);
        mockWelperPayoutLedger.upsertLedgerForLateCancellationFee.mockRejectedValueOnce(new Error('db down'));

        await expect(service.onBookingCanceled(booking.id, { chargeLateCancellationFee: true })).resolves.toEqual({
          lateFeeCents: 5650,
        });
        expect(booking.cancellationFeeCents).toBe(5650);
      });
    });

    it('preserves a separate payment row for every authorization attempt', async () => {
      const booking = {
        id: 'booking-history',
        customerId: 'customer-1',
        welperId: 'welper-1',
        scheduledDate: '2026-08-01',
        scheduledStartTime: '12:00',
        scheduledEndTime: '14:00',
        timezoneOffsetMinutes: 0,
      } as BookingRequest;
      mockBookingPaymentRepo.findOne.mockResolvedValue(null);
      mockBookingPaymentRepo.create.mockImplementation((value) => value as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation(async (value) => value);
      mockBookingRepo.save.mockImplementation(async (value) => value);
      const persist = service as unknown as {
        upsertBookingPaymentRow: (
          targetBooking: BookingRequest,
          paymentIntent: Stripe.PaymentIntent,
          amountCents: number,
        ) => Promise<BookingPayment>;
      };
      const makePi = (id: string, chargeId: string) =>
        ({
          id,
          status: 'requires_capture',
          latest_charge: {
            id: chargeId,
            payment_method_details: {
              card: {
                brand: 'visa',
                capture_before: Math.floor(Date.parse('2026-08-03T12:00:00Z') / 1000),
              },
            },
          },
        }) as unknown as Stripe.PaymentIntent;

      await persist.upsertBookingPaymentRow(booking, makePi('pi_1', 'ch_1'), 5650);
      await persist.upsertBookingPaymentRow(booking, makePi('pi_2', 'ch_2'), 5650);

      expect(mockBookingPaymentRepo.create).toHaveBeenCalledTimes(2);
      expect(mockBookingPaymentRepo.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ stripePaymentIntentId: 'pi_1' }),
      );
      expect(mockBookingPaymentRepo.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ stripePaymentIntentId: 'pi_2' }),
      );
    });
  });

  describe('promo receipt capture', () => {
    function retryFixture(totalCents = 900) {
      const booking = { id: 'retry', customerId: 'c1', welperId: 'w1', status: BookingRequestStatus.COMPLETED };
      const hold = { id: 'hold', bookingId: booking.id, stripePaymentIntentId: 'pi_hold', amountCents: 1000,
        status: BookingPaymentRecordStatus.AUTHORIZED, paymentKind: BookingPaymentKind.HOLD };
      let delta: Record<string, unknown> | null = null;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockReceiptRepo.findOne.mockResolvedValue({ id: 'saved', totalCents });
      mockBookingPaymentRepo.findOne.mockImplementation(async options => options?.where?.paymentKind === BookingPaymentKind.HOLD ? hold : delta);
      mockBookingPaymentRepo.create.mockImplementation(row => ({ id: 'delta', ...row }));
      mockBookingPaymentRepo.save.mockImplementation(async row => {
        if (row.paymentKind === BookingPaymentKind.DELTA_RECEIPT) delta = row;
        return row;
      });
      jest.spyOn(service, 'ensureStripeCustomer').mockResolvedValue({ stripeCustomerId: 'cus', stripeDefaultPaymentMethodId: 'pm' } as UserAccount);
      jest.spyOn(service, 'tryCompletePaymentReleasedForBooking').mockResolvedValue(undefined);
      const intents = {
        retrieve: jest.fn().mockResolvedValue({ id: 'pi_hold', status: 'requires_capture' }),
        capture: jest.fn().mockResolvedValue({ id: 'pi_hold', status: 'succeeded', amount_received: Math.min(totalCents, 1000) }),
        create: jest.fn().mockResolvedValue({ id: 'pi_delta', status: 'requires_confirmation', amount: totalCents - 1000 }),
        confirm: jest.fn().mockResolvedValue({ id: 'pi_delta', status: 'succeeded', amount_received: totalCents - 1000 }),
        cancel: jest.fn(),
      };
      (service as unknown as { stripe: unknown }).stripe = { paymentIntents: intents };
      return { params: { bookingId: 'retry', customerId: 'c1', welperId: 'w1', receiptId: 'saved', receiptTotalCents: totalCents }, intents, hold, booking };
    }

    it('does not recapture after Stripe succeeded but its capture response was lost', async () => {
      const { params, intents, hold } = retryFixture();
      intents.capture.mockImplementationOnce(async () => {
        intents.retrieve.mockResolvedValue({ id: 'pi_hold', status: 'succeeded', amount_received: 900 });
        throw new Error('connection lost after Stripe capture');
      });
      await expect(service.captureForServiceReceipt(params)).rejects.toThrow('connection lost');
      await service.captureForServiceReceipt({ ...params, receiptTotalCents: 999999 });
      expect(intents.capture).toHaveBeenCalledTimes(1);
      expect(intents.create).not.toHaveBeenCalled();
      expect(hold.status).toBe(BookingPaymentRecordStatus.CAPTURED);
      expect(hold).toMatchObject({ capturedAmountCents: 900 });
    });

    it('reuses a paid delta after an ambiguous confirmation error without charging twice', async () => {
      const { params, intents } = retryFixture(1500);
      const deltaPaid = { id: 'pi_delta', status: 'succeeded', amount: 500, amount_received: 500 };
      intents.confirm.mockImplementationOnce(async () => {
        intents.retrieve.mockImplementation(async id => id === 'pi_hold'
          ? { id, status: 'succeeded', amount_received: 1000 } : deltaPaid);
        throw new Error('connection lost after delta confirmation');
      });
      await service.captureForServiceReceipt(params);
      await service.captureForServiceReceipt(params);
      expect(intents.create).toHaveBeenCalledTimes(1);
      expect(intents.confirm).toHaveBeenCalledTimes(1);
      expect(intents.capture).toHaveBeenCalledTimes(1);
      expect(intents.cancel).not.toHaveBeenCalled();
    });

    it('does not retry customer authentication or processing by confirming again', async () => {
      const { params, intents } = retryFixture(1500);
      intents.confirm.mockResolvedValue({ id: 'pi_delta', status: 'requires_action', amount: 500, client_secret: 'secret' });
      await service.captureForServiceReceipt(params);
      intents.retrieve.mockImplementation(async id => id === 'pi_hold'
        ? { id, status: 'succeeded', amount_received: 1000 }
        : { id, status: 'requires_action', amount: 500, client_secret: 'secret' });
      const result = await service.captureForServiceReceipt(params);
      expect(result.deltaPayment?.requiresAction).toBe(true);
      expect(intents.confirm).toHaveBeenCalledTimes(1);
    });

    it('leaves an unconfirmed customer-authentication fallback for the customer, not the scheduler', async () => {
      const { params, intents } = retryFixture(1500);
      intents.confirm.mockRejectedValue({ type: 'StripeCardError', code: 'authentication_required' });
      intents.create.mockResolvedValueOnce({ id: 'pi_delta', status: 'requires_confirmation', amount: 500 })
        .mockResolvedValueOnce({ id: 'pi_sca', status: 'requires_confirmation', amount: 500, client_secret: 'customer-secret' });
      await service.captureForServiceReceipt(params);
      intents.retrieve.mockImplementation(async id => id === 'pi_hold'
        ? { id, status: 'succeeded', amount_received: 1000 }
        : { id, status: 'requires_confirmation', amount: 500, client_secret: 'customer-secret' });
      const result = await service.captureForServiceReceipt(params);
      expect(result.deltaPayment).toMatchObject({ requiresAction: true, clientSecret: 'customer-secret' });
      expect(intents.confirm).toHaveBeenCalledTimes(1);
      expect(intents.create).toHaveBeenCalledTimes(2);
      expect(intents.cancel).toHaveBeenCalledTimes(1);
    });

    it('charges the whole receipt as a new payment when the hold expired or was cancelled', async () => {
      const { params, intents, hold } = retryFixture(900);
      intents.retrieve.mockImplementation(async id => id === 'pi_hold'
        ? { id, status: 'canceled', cancellation_reason: 'automatic' }
        : { id, status: 'succeeded', amount: 900, amount_received: 900 });
      intents.create.mockResolvedValue({ id: 'pi_delta', status: 'requires_confirmation', amount: 900 });
      intents.confirm.mockResolvedValue({ id: 'pi_delta', status: 'succeeded', amount_received: 900 });

      const result = await service.captureForServiceReceipt(params);

      expect(result.primaryCapturedCents).toBe(0);
      expect(intents.capture).not.toHaveBeenCalled();
      expect(intents.create).toHaveBeenCalledTimes(1);
      expect(intents.create.mock.calls[0][0]).toMatchObject({ amount: 900, currency: 'cad', payment_method: 'pm' });
      expect(intents.confirm).toHaveBeenCalledTimes(1);
      expect(hold.status).toBe(BookingPaymentRecordStatus.CANCELED);

      // A retry (scheduler or API) reuses the paid payment instead of charging again.
      await service.captureForServiceReceipt(params);
      expect(intents.create).toHaveBeenCalledTimes(1);
      expect(intents.confirm).toHaveBeenCalledTimes(1);
      expect(intents.capture).not.toHaveBeenCalled();
    });

    it('hands the customer a client secret when the bank wants authentication for a charge without a hold', async () => {
      const { params, intents } = retryFixture(900);
      intents.retrieve.mockResolvedValue({ id: 'pi_hold', status: 'canceled' });
      intents.create.mockResolvedValue({ id: 'pi_delta', status: 'requires_confirmation', amount: 900 });
      intents.confirm.mockResolvedValue({ id: 'pi_delta', status: 'requires_action', amount: 900, client_secret: 'secret' });

      const result = await service.captureForServiceReceipt(params);

      expect(result).toMatchObject({ primaryCapturedCents: 0, deltaPayment: { requiresAction: true, clientSecret: 'secret' } });
      expect(intents.capture).not.toHaveBeenCalled();
    });

    it('still refuses a hold that is neither capturable nor gone', async () => {
      const { params, intents } = retryFixture(900);
      intents.retrieve.mockResolvedValue({ id: 'pi_hold', status: 'requires_action' });
      await expect(service.captureForServiceReceipt(params)).rejects.toThrow('cannot be captured');
      expect(intents.create).not.toHaveBeenCalled();
    });

    it('refuses receipt retries during a dispute before calling Stripe', async () => {
      const { params, intents, booking } = retryFixture();
      booking.status = BookingRequestStatus.DISPUTED;
      await expect(service.captureForServiceReceipt(params)).rejects.toThrow('booking state');
      expect(intents.retrieve).not.toHaveBeenCalled();
      expect(intents.capture).not.toHaveBeenCalled();
    });

    it('scheduled recovery retries the persisted receipt and continues after a failed booking', async () => {
      const receipts = [{ id: 'r1', bookingId: 'b1', totalCents: 1234 }, { id: 'r2', bookingId: 'b2', totalCents: 5678 }];
      const qb = { innerJoin: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(), take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(receipts) };
      mockReceiptRepo.createQueryBuilder.mockReturnValue(qb);
      mockBookingRepo.findOne.mockImplementation(async options => ({ id: options.where.id, customerId: 'c1', welperId: 'w1' }));
      const capture = jest.spyOn(service, 'captureForServiceReceipt').mockRejectedValueOnce(new Error('temporary error'))
        .mockResolvedValue({ primaryCapturedCents: 5678 });
      await service.reconcileCompletedServiceReceipts();
      expect(qb.where).toHaveBeenCalledWith('booking.status = :status', { status: BookingRequestStatus.COMPLETED });
      expect(capture).toHaveBeenCalledTimes(2);
      expect(capture).toHaveBeenLastCalledWith({ bookingId: 'b2', customerId: 'c1', welperId: 'w1', receiptId: 'r2', receiptTotalCents: 5678 });
      expect(mockReceiptRepo.update).toHaveBeenCalledTimes(2);
    });
    it('splits a tiny balance into a valid 50-cent delta without changing the final total', async () => {
      const hold = { id: 'hold', bookingId: 'promo', stripePaymentIntentId: 'pi_hold', amountCents: 125, status: BookingPaymentRecordStatus.AUTHORIZED, customerId: 'c1', welperId: 'w1', currency: 'cad' };
      mockBookingPaymentRepo.findOne.mockImplementation(async options => options?.where?.paymentKind === BookingPaymentKind.HOLD ? hold : null);
      mockBookingPaymentRepo.save.mockImplementation(async row => row);
      mockBookingPaymentRepo.create.mockImplementation(row => ({ ...row, id: 'delta' }));
      mockBookingRepo.findOne.mockResolvedValue({ id: 'promo', customerId: 'c1', welperId: 'w1', status: BookingRequestStatus.COMPLETED, promo: { percentage: 10 } });
      mockReceiptRepo.findOne.mockResolvedValue({ id: 'receipt', totalCents: 126 });
      jest.spyOn(service as never, 'ensureStripeCustomer' as never).mockResolvedValue({ stripeCustomerId: 'cus_test', stripeDefaultPaymentMethodId: 'pm_test' } as never);
      jest.spyOn(service, 'tryCompletePaymentReleasedForBooking').mockResolvedValue(undefined);
      const capture = jest.fn().mockResolvedValue({ status: 'succeeded', amount_received: 76 });
      const create = jest.fn().mockResolvedValue({ id: 'pi_delta', amount: 50, status: 'requires_confirmation' });
      (service as unknown as { stripe: unknown }).stripe = { paymentIntents: {
        capture, create,
        retrieve: jest.fn().mockResolvedValue({ status: 'requires_capture' }),
        confirm: jest.fn().mockResolvedValue({ status: 'succeeded' }),
      } };
      await service.captureForServiceReceipt({ bookingId: 'promo', customerId: 'c1', welperId: 'w1', receiptId: 'receipt', receiptTotalCents: 126 });
      expect(capture).toHaveBeenCalledWith('pi_hold', { amount_to_capture: 76 }, expect.objectContaining({ idempotencyKey: 'receipt-receipt-capture-pi_hold' }));
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ amount: 50 }), expect.anything());
      expect(hold).toMatchObject({ capturedAmountCents: 76 });
    });
  });

  describe('syncPaymentIntentFromWebhook', () => {
    it('redeems the promo only when the receipt is fully paid, including repeated callbacks', async () => {
      const promo = { id: 'promo', code: 'SAVE10', percentage: 10, revision: 'revision', usageType: 'once_per_customer' as const };
      const booking = { id: 'promo-paid', status: BookingRequestStatus.COMPLETED, customerId: 'c1', welperId: 'w1', promo } as BookingRequest;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingPaymentRepo.find.mockResolvedValue([{ status: BookingPaymentRecordStatus.REQUIRES_ACTION, amountCents: 1000, paymentKind: BookingPaymentKind.DELTA_RECEIPT }]);
      const promotions = (service as unknown as { promotionsService: PromotionsService }).promotionsService;
      await service.tryCompletePaymentReleasedForBooking(booking.id);
      expect(promotions.transition).not.toHaveBeenCalled();
      mockBookingPaymentRepo.find.mockResolvedValue([{ status: BookingPaymentRecordStatus.CAPTURED, capturedAt: new Date(), capturedAmountCents: 1000, stripeFeeCents: 30, stripeBalanceTransactionId: 'txn_paid', paymentKind: BookingPaymentKind.HOLD }]);
      await service.tryCompletePaymentReleasedForBooking(booking.id);
      await service.tryCompletePaymentReleasedForBooking(booking.id);
      expect(booking.status).toBe(BookingRequestStatus.PAYMENT_RELEASED);
      expect(promotions.transition).toHaveBeenCalledWith(expect.anything(), booking.id, 'redeemed');
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).toHaveBeenCalled();
    });
    it('moves booking from completed to payment_released when PI succeeds', async () => {
      const bookingId = 'b1';
      const row: Partial<BookingPayment> = {
        id: 'pay1',
        bookingId,
        stripePaymentIntentId: 'pi_1',
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 1000,
        currency: 'cad',
        paymentKind: BookingPaymentKind.HOLD,
      };
      mockBookingPaymentRepo.findOne.mockResolvedValue(row as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation((r) => Promise.resolve(r as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([
        {
          ...row,
          status: BookingPaymentRecordStatus.CAPTURED,
          paymentKind: BookingPaymentKind.HOLD,
          capturedAt: new Date(),
          capturedAmountCents: 1000,
        } as BookingPayment,
      ]);

      const booking = {
        id: bookingId,
        status: BookingRequestStatus.COMPLETED,
      } as BookingRequest;
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockBookingRepo.save.mockImplementation((b) => Promise.resolve(b as BookingRequest));

      const pi = {
        id: 'pi_1',
        status: 'succeeded',
        amount_received: 1000,
      } as Stripe.PaymentIntent;

      await service.syncPaymentIntentFromWebhook(pi);

      expect(mockBookingRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: BookingRequestStatus.PAYMENT_RELEASED,
        }),
      );
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).toHaveBeenCalled();
    });

    it('NOTIFICATIONS-001: emits PAYMENT capture notification to customer on PI capture', async () => {
      const bookingId = 'b-emit';
      const row: Partial<BookingPayment> = {
        id: 'pay-emit',
        bookingId,
        stripePaymentIntentId: 'pi_emit',
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 5000,
        currency: 'cad',
        paymentKind: BookingPaymentKind.HOLD,
        customerId: 'cust-emit',
        welperId: 'welp-emit',
      };
      mockBookingPaymentRepo.findOne.mockResolvedValue(row as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation((r) => Promise.resolve(r as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([]);
      mockBookingRepo.findOne.mockResolvedValue({
        id: bookingId,
        status: BookingRequestStatus.PAYMENT_RELEASED,
        customerId: 'cust-emit',
        welperId: 'welp-emit',
      } as BookingRequest);

      const pi = {
        id: 'pi_emit',
        status: 'succeeded',
        amount_received: 5000,
      } as Stripe.PaymentIntent;
      await service.syncPaymentIntentFromWebhook(pi);

      // Already payment_released → no welper payout email on this path; only customer capture.
      expect(mockNotificationService.emitForUser).toHaveBeenCalledTimes(1);
      const customerCall = mockNotificationService.emitForUser.mock.calls[0];
      expect(customerCall[0]).toBe('cust-emit');
      expect(customerCall[1].category).toBe(NotificationCategory.PAYMENT);
      expect(customerCall[1].paymentEmailType).toBe('payment_captured_customer');
      expect(customerCall[1].paymentEmailVariables).toEqual(
        expect.objectContaining({ amount: '50.00', currency: 'CAD' }),
      );
    });

    it('NOTIFICATIONS-001: emits welper payout email with ledger net on payment release', async () => {
      const bookingId = 'b-emit-release';
      const row: Partial<BookingPayment> = {
        id: 'pay-emit-release',
        bookingId,
        stripePaymentIntentId: 'pi_emit_release',
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 3737,
        currency: 'cad',
        paymentKind: BookingPaymentKind.HOLD,
        customerId: 'cust-emit',
        welperId: 'welp-emit',
      };
      mockBookingPaymentRepo.findOne.mockResolvedValue(row as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation((r) => Promise.resolve(r as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([
        {
          ...row,
          status: BookingPaymentRecordStatus.CAPTURED,
          capturedAt: new Date(),
          capturedAmountCents: 3737,
        } as BookingPayment,
      ]);
      mockReceiptRepo.findOne.mockResolvedValue({
        bookingId,
        subtotalCents: 7313,
        taxCents: 1095,
        totalCents: 3737,
        currency: 'cad',
      });
      mockWelperPayoutLedger.upsertLedgerForReleasedBooking.mockResolvedValue({
        welperNetCents: 5850,
      });
      mockBookingRepo.findOne.mockResolvedValue({
        id: bookingId,
        status: BookingRequestStatus.COMPLETED,
        customerId: 'cust-emit',
        welperId: 'welp-emit',
      } as BookingRequest);
      mockBookingRepo.save.mockImplementation((b) => Promise.resolve(b as BookingRequest));

      const pi = {
        id: 'pi_emit_release',
        status: 'succeeded',
        amount_received: 3737,
      } as Stripe.PaymentIntent;
      await service.syncPaymentIntentFromWebhook(pi);

      const welperCall = mockNotificationService.emitForUser.mock.calls.find(
        (c) => c[0] === 'welp-emit',
      );
      expect(welperCall).toBeDefined();
      expect(welperCall![1].paymentEmailType).toBe('payment_captured_welper');
      expect(welperCall![1].paymentEmailVariables).toEqual(
        expect.objectContaining({ amount: '58.50', currency: 'CAD' }),
      );
      // Must not use the hold capture amount (37.37).
      expect(welperCall![1].paymentEmailVariables.amount).not.toBe('37.37');
    });

    it('NOTIFICATIONS-001: emit failure does not block payment release write', async () => {
      const bookingId = 'b-emit-fail';
      const row: Partial<BookingPayment> = {
        bookingId,
        stripePaymentIntentId: 'pi_fail_emit',
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 1000,
        currency: 'cad',
        paymentKind: BookingPaymentKind.HOLD,
        customerId: 'cust-emit',
        welperId: 'welp-emit',
      };
      mockBookingPaymentRepo.findOne.mockResolvedValue(row as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation((r) => Promise.resolve(r as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([]);
      mockBookingRepo.findOne.mockResolvedValue({
        id: bookingId,
        status: BookingRequestStatus.PAYMENT_RELEASED,
      } as BookingRequest);
      mockNotificationService.emitForUser.mockRejectedValueOnce(new Error('email service down'));

      const pi = {
        id: 'pi_fail_emit',
        status: 'succeeded',
        amount_received: 1000,
      } as Stripe.PaymentIntent;
      await expect(service.syncPaymentIntentFromWebhook(pi)).resolves.toBeUndefined();
    });

    it('does not change booking when already payment_released', async () => {
      const bookingId = 'b1';
      const row: Partial<BookingPayment> = {
        bookingId,
        stripePaymentIntentId: 'pi_1',
        status: BookingPaymentRecordStatus.AUTHORIZED,
        amountCents: 1000,
        currency: 'cad',
        paymentKind: BookingPaymentKind.HOLD,
      };
      mockBookingPaymentRepo.findOne.mockResolvedValue(row as BookingPayment);
      mockBookingPaymentRepo.save.mockImplementation((r) => Promise.resolve(r as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([]);

      mockBookingRepo.findOne.mockResolvedValue({
        id: bookingId,
        status: BookingRequestStatus.PAYMENT_RELEASED,
      } as BookingRequest);

      const pi = {
        id: 'pi_1',
        status: 'succeeded',
        amount_received: 1000,
      } as Stripe.PaymentIntent;
      await service.syncPaymentIntentFromWebhook(pi);

      // The webhook writes authorization columns only, never the booking status.
      expect(mockBookingRepo.save).not.toHaveBeenCalled();
      expect(mockBookingRepo.update).toHaveBeenCalledWith(
        { id: bookingId },
        expect.not.objectContaining({ status: expect.anything() }),
      );
    });

    it('does not release when a failed receipt delta leaves the receipt underpaid', async () => {
      const bookingId = 'b-underpaid';
      const hold = {
        bookingId,
        stripePaymentIntentId: 'pi_hold',
        status: BookingPaymentRecordStatus.CAPTURED,
        amountCents: 1000,
        capturedAmountCents: 1000,
        capturedAt: new Date(),
        paymentKind: BookingPaymentKind.HOLD,
      } as BookingPayment;
      const delta = {
        bookingId,
        stripePaymentIntentId: 'pi_delta',
        status: BookingPaymentRecordStatus.FAILED,
        amountCents: 500,
        capturedAt: null,
        paymentKind: BookingPaymentKind.DELTA_RECEIPT,
      } as BookingPayment;
      mockBookingPaymentRepo.findOne.mockResolvedValue(hold);
      mockBookingPaymentRepo.save.mockImplementation((row) => Promise.resolve(row as BookingPayment));
      mockBookingPaymentRepo.find.mockResolvedValue([hold, delta]);
      mockBookingRepo.findOne.mockResolvedValue({
        id: bookingId,
        status: BookingRequestStatus.COMPLETED,
      } as BookingRequest);
      mockReceiptRepo.findOne.mockResolvedValue({
        bookingId,
        subtotalCents: 1327,
        taxCents: 173,
        totalCents: 1500,
      });

      await service.syncPaymentIntentFromWebhook({
        id: 'pi_hold',
        status: 'succeeded',
        amount_received: 1000,
      } as Stripe.PaymentIntent);

      // The webhook writes authorization columns only, never the booking status.
      expect(mockBookingRepo.save).not.toHaveBeenCalled();
      expect(mockBookingRepo.update).toHaveBeenCalledWith(
        { id: bookingId },
        expect.not.objectContaining({ status: expect.anything() }),
      );
      expect(mockWelperPayoutLedger.upsertLedgerForReleasedBooking).not.toHaveBeenCalled();
    });
  });

  describe('saved payment method ownership', () => {
    it('rejects setting a payment method owned by another Stripe customer', async () => {
      mockUserRepo.findOne.mockResolvedValue({
        id: 'user-1',
        stripeCustomerId: 'cus_owner',
      });
      const retrieve = jest.fn().mockResolvedValue({
        id: 'pm_other',
        customer: 'cus_other',
      });
      const attach = jest.fn();
      (service as unknown as { stripe: unknown }).stripe = {
        paymentMethods: { retrieve, attach },
        customers: { update: jest.fn() },
      };

      await expect(service.setDefaultPaymentMethod('user-1', 'pm_other')).rejects.toThrow(
        'Payment method does not belong to this account',
      );
      expect(attach).not.toHaveBeenCalled();
    });

    it('rejects detaching a payment method owned by another Stripe customer', async () => {
      mockUserRepo.findOne.mockResolvedValue({
        id: 'user-1',
        stripeCustomerId: 'cus_owner',
        stripeDefaultPaymentMethodId: null,
      });
      const detach = jest.fn();
      (service as unknown as { stripe: unknown }).stripe = {
        paymentMethods: {
          retrieve: jest.fn().mockResolvedValue({
            id: 'pm_other',
            customer: 'cus_other',
          }),
          detach,
        },
      };

      await expect(service.detachPaymentMethod('user-1', 'pm_other')).rejects.toThrow(
        'Payment method does not belong to this account',
      );
      expect(detach).not.toHaveBeenCalled();
    });

    it('promotes the newest remaining card when the default card is removed', async () => {
      const user = {
        id: 'user-1',
        stripeCustomerId: 'cus_owner',
        stripeDefaultPaymentMethodId: 'pm_default',
      } as UserAccount;
      mockUserRepo.findOne.mockResolvedValue(user);
      mockUserRepo.save.mockImplementation(async (row) => row);
      const detach = jest.fn().mockResolvedValue({ id: 'pm_default' });
      const updateCustomer = jest.fn().mockResolvedValue({});
      (service as unknown as { stripe: unknown }).stripe = {
        paymentMethods: {
          retrieve: jest.fn().mockResolvedValue({
            id: 'pm_default',
            customer: 'cus_owner',
          }),
          detach,
          list: jest.fn().mockResolvedValue({
            data: [
              { id: 'pm_older', created: 100 },
              { id: 'pm_newer', created: 200 },
            ],
          }),
        },
        customers: { update: updateCustomer },
      };

      await service.detachPaymentMethod('user-1', 'pm_default');

      expect(detach).toHaveBeenCalledWith('pm_default');
      expect(updateCustomer).toHaveBeenCalledWith('cus_owner', {
        invoice_settings: { default_payment_method: 'pm_newer' },
      });
      expect(user.stripeDefaultPaymentMethodId).toBe('pm_newer');
      expect(mockCustomerProfile.refreshProfileCompletionFromPayment).toHaveBeenCalledWith(
        'user-1',
      );
    });

    it('clears the default when its card is removed and no cards remain', async () => {
      const user = {
        id: 'user-1',
        stripeCustomerId: 'cus_owner',
        stripeDefaultPaymentMethodId: 'pm_default',
      } as UserAccount;
      mockUserRepo.findOne.mockResolvedValue(user);
      mockUserRepo.save.mockImplementation(async (row) => row);
      const updateCustomer = jest.fn().mockResolvedValue({});
      (service as unknown as { stripe: unknown }).stripe = {
        paymentMethods: {
          retrieve: jest.fn().mockResolvedValue({
            id: 'pm_default',
            customer: 'cus_owner',
          }),
          detach: jest.fn().mockResolvedValue({ id: 'pm_default' }),
          list: jest.fn().mockResolvedValue({ data: [] }),
        },
        customers: { update: updateCustomer },
      };

      await service.detachPaymentMethod('user-1', 'pm_default');

      expect(updateCustomer).toHaveBeenCalledWith('cus_owner', {
        invoice_settings: { default_payment_method: '' },
      });
      expect(user.stripeDefaultPaymentMethodId).toBeNull();
    });

    it('promotes a remaining card for a detached webhook without a customer id', async () => {
      mockWebhookClaim();
      const user = {
        id: 'user-1',
        stripeCustomerId: 'cus_owner',
        stripeDefaultPaymentMethodId: 'pm_default',
      } as UserAccount;
      mockUserRepo.findOne.mockResolvedValue(user);
      mockUserRepo.save.mockImplementation(async (row) => row);
      const updateCustomer = jest.fn().mockResolvedValue({});
      (service as unknown as { stripe: unknown }).stripe = {
        paymentMethods: {
          list: jest.fn().mockResolvedValue({
            data: [{ id: 'pm_replacement', created: 100 }],
          }),
        },
        customers: { update: updateCustomer },
      };

      await service.processWebhookEvent({
        id: 'evt_payment_method_detached',
        type: 'payment_method.detached',
        data: {
          object: {
            id: 'pm_default',
            object: 'payment_method',
            customer: null,
          },
        },
      } as Stripe.Event);

      expect(mockUserRepo.findOne).toHaveBeenCalledWith({
        where: { stripeDefaultPaymentMethodId: 'pm_default' },
      });
      expect(updateCustomer).toHaveBeenCalledWith('cus_owner', {
        invoice_settings: { default_payment_method: 'pm_replacement' },
      });
      expect(user.stripeDefaultPaymentMethodId).toBe('pm_replacement');
    });
  });
});
