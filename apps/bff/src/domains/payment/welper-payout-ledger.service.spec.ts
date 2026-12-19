import type { EntityManager } from 'typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { WelperPayoutLedgerService, STRIPE_FEE_PENDING_REASON } from './welper-payout-ledger.service';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import { PayoutBatch } from './entities/payout-batch.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { BookingServiceReceipt } from '../booking/entities/booking-service-receipt.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';

describe('WelperPayoutLedgerService', () => {
  let service: WelperPayoutLedgerService;

  const mockLedgerRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(async (row: WelperPayoutLedger) => row),
    create: jest.fn((row: Partial<WelperPayoutLedger>) => ({
      id: 'ledger-1',
      ...row,
    })),
    update: jest.fn(),
  };
  const mockBatchRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (x) => x),
  };
  const mockBookingRepo = { findOne: jest.fn() };
  const mockReceiptRepo = { findOne: jest.fn() };
  const mockBookingPaymentRepo = { find: jest.fn().mockResolvedValue([]) };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockBookingPaymentRepo.find.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WelperPayoutLedgerService,
        {
          provide: ConfigService,
          useValue: { get: jest.fn(() => undefined) },
        },
        {
          provide: getRepositoryToken(WelperPayoutLedger),
          useValue: mockLedgerRepo,
        },
        { provide: getRepositoryToken(PayoutBatch), useValue: mockBatchRepo },
        {
          provide: getRepositoryToken(BookingRequest),
          useValue: mockBookingRepo,
        },
        {
          provide: getRepositoryToken(BookingServiceReceipt),
          useValue: mockReceiptRepo,
        },
        {
          provide: getRepositoryToken(BookingPayment),
          useValue: mockBookingPaymentRepo,
        },
      ],
    }).compile();
    service = module.get(WelperPayoutLedgerService);
  });

  describe('createLedgerForPaymentReleased', () => {
    it('subtracts a regular refund that arrived before the first payout line', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 2825 }]);
      const row = await service.upsertLedgerForReleasedBooking(
        { id: 'early', paymentReleasedAt: new Date() } as BookingRequest,
        { subtotalCents: 5000, totalCents: 5650, taxCents: 650, stripeTaxTransactionStatus: 'succeeded' } as BookingServiceReceipt,
        { totalFeeCents: 100, allSynced: true },
      );
      expect(row).toMatchObject({ welperGrossCents: 4000, welperRefundCents: 2000, welperNetCents: 2000 });
    });

    it.each([[2825, 5000], [5650, 10000]])('accounts for a %i-cent promo refund recorded before ledger creation', async (refunded, share) => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: refunded }]);
      const booking = { id: 'early-refund', paymentReleasedAt: new Date() } as BookingRequest;
      const receipt = { originalSubtotalCents: 12500, discountCents: 7500, subtotalCents: 5000,
        totalCents: 5650, taxCents: 650, stripeTaxTransactionStatus: 'succeeded' } as BookingServiceReceipt;
      const ledger = await service.upsertLedgerForReleasedBooking(booking, receipt, { totalFeeCents: 100, allSynced: true });
      expect(ledger.welperRefundCents).toBe(share);
      expect(ledger.welperNetCents).toBe(10000 - share);
      if (refunded === 5650) expect(ledger.status).toBe(WelperPayoutLedgerStatus.EXCLUDED);
    });

    it('never restores a previously accounted promo refund when a ledger refresh reads less', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({ status: WelperPayoutLedgerStatus.PENDING, welperRefundCents: 5000 });
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 100 }]);
      const ledger = await service.upsertLedgerForReleasedBooking({ id: 'b', paymentReleasedAt: new Date() } as BookingRequest,
        { originalSubtotalCents: 12500, discountCents: 7500, subtotalCents: 5000, totalCents: 5650, stripeTaxTransactionStatus: 'succeeded' } as BookingServiceReceipt,
        { totalFeeCents: 100, allSynced: true });
      expect(ledger.welperRefundCents).toBe(5000);
    });
    it('preserves Welper earnings and records negative platform earnings for a funded discount', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      const booking = { id: 'promo-booking', welperId: 'w1', customerId: 'c1', paymentReleasedAt: new Date() } as BookingRequest;
      const receipt = { originalSubtotalCents: 12500, subtotalCents: 5000, discountCents: 7500, taxCents: 650, totalCents: 5650, stripeTaxTransactionStatus: 'succeeded' } as BookingServiceReceipt;
      const row = await service.upsertLedgerForReleasedBooking(booking, receipt, { totalFeeCents: 100, allSynced: true });
      expect(row).toMatchObject({ customerSubtotalCents: 5000, originalSubtotalCents: 12500, discountCents: 7500, welperGrossCents: 10000, welperNetCents: 10000, platformGrossCents: -5000 });
    });
    const booking = {
      id: 'booking-1',
      welperId: 'w1',
      customerId: 'c1',
      status: BookingRequestStatus.PAYMENT_RELEASED,
      paymentReleasedAt: new Date('2026-06-01T12:00:00.000Z'),
    } as BookingRequest;

    const receipt = {
      subtotalCents: 12500,
      taxCents: 1625,
      totalCents: 14125,
    } as BookingServiceReceipt;

    beforeEach(() => {
      mockBookingRepo.findOne.mockResolvedValue(booking);
      mockReceiptRepo.findOne.mockResolvedValue(receipt);
    });

    it('does not duplicate when ledger already exists as pending', async () => {
      const existing = {
        id: 'ledger-1',
        bookingId: 'booking-1',
        status: WelperPayoutLedgerStatus.PENDING,
        welperRefundCents: 0,
      } as WelperPayoutLedger;
      mockLedgerRepo.findOne.mockResolvedValue(existing);

      await service.createLedgerForPaymentReleased('booking-1');

      expect(mockLedgerRepo.save).toHaveBeenCalledTimes(1);
      expect(mockLedgerRepo.create).not.toHaveBeenCalled();
      expect(existing.welperGrossCents).toBe(10000);
      expect(existing.platformGrossCents).toBe(2500);
    });

    it('returns existing row without update when already transferred', async () => {
      const existing = {
        id: 'ledger-1',
        bookingId: 'booking-1',
        status: WelperPayoutLedgerStatus.TRANSFERRED,
      } as WelperPayoutLedger;
      mockLedgerRepo.findOne.mockResolvedValue(existing);

      const result = await service.createLedgerForPaymentReleased('booking-1');

      expect(result).toBe(existing);
      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
    });

    it('excludes ledger when Stripe fees are not synced', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      mockBookingPaymentRepo.find.mockResolvedValue([
        {
          stripePaymentIntentId: 'pi_1',
          stripeFeeCents: null,
          stripeBalanceTransactionId: null,
        },
      ]);

      const result = await service.createLedgerForPaymentReleased('booking-1');

      expect(result?.status).toBe(WelperPayoutLedgerStatus.EXCLUDED);
      expect(result?.exclusionReason).toBe(STRIPE_FEE_PENDING_REASON);
      expect(result?.stripeFeeCents).toBeNull();
    });
  });

  describe('late cancellation fee', () => {
    const cancelled = {
      id: 'late-cancel',
      welperId: 'w1',
      customerId: 'c1',
      status: BookingRequestStatus.CANCELLED,
      cancellationFeeCents: 5650,
    } as BookingRequest;
    const capturedAt = new Date('2026-12-01T15:00:00Z');
    const fee = { subtotalCents: 5000, taxCents: 650, totalCents: 5650, capturedAt };

    it('gives the welper one hour at their own rate and keeps the service fee', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      jest.spyOn(service, 'syncStripeFeesForBooking').mockResolvedValue({ totalFeeCents: 194, allSynced: true });

      const line = await service.upsertLedgerForLateCancellationFee(cancelled, fee);

      expect(line).toEqual(
        expect.objectContaining({
          bookingId: 'late-cancel',
          welperId: 'w1',
          paymentReleasedAt: capturedAt,
          customerSubtotalCents: 5000,
          customerTaxCents: 650,
          customerTotalCents: 5650,
          welperGrossCents: 4000,
          welperNetCents: 4000,
          platformGrossCents: 1000,
          stripeFeeCents: 194,
          status: WelperPayoutLedgerStatus.PENDING,
          exclusionReason: null,
        }),
      );
    });

    it('holds the line back until the Stripe fee is known, then releases it on refresh', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      const sync = jest.spyOn(service, 'syncStripeFeesForBooking');
      sync.mockResolvedValueOnce({ totalFeeCents: 0, allSynced: false });

      const waiting = await service.upsertLedgerForLateCancellationFee(cancelled, fee);
      expect(waiting?.status).toBe(WelperPayoutLedgerStatus.EXCLUDED);
      expect(waiting?.exclusionReason).toBe(STRIPE_FEE_PENDING_REASON);
      expect(waiting?.stripeFeeCents).toBeNull();

      // The admin "refresh pending fees" action goes through createLedgerForPaymentReleased.
      mockBookingRepo.findOne.mockResolvedValue(cancelled);
      mockLedgerRepo.findOne.mockResolvedValue(waiting);
      sync.mockResolvedValueOnce({ totalFeeCents: 194, allSynced: true });

      const released = await service.createLedgerForPaymentReleased('late-cancel');
      expect(released?.status).toBe(WelperPayoutLedgerStatus.PENDING);
      expect(released?.exclusionReason).toBeNull();
      expect(released?.welperNetCents).toBe(4000);
      expect(released?.stripeFeeCents).toBe(194);
      expect(mockReceiptRepo.findOne).not.toHaveBeenCalled();
    });

    it('creates nothing on a refresh when no fee line was ever recorded', async () => {
      mockLedgerRepo.findOne.mockResolvedValue(null);
      expect(await service.upsertLedgerForLateCancellationFee(cancelled)).toBeNull();
      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
    });

    it('leaves a line that was already transferred untouched', async () => {
      const paid = { status: WelperPayoutLedgerStatus.TRANSFERRED, welperNetCents: 4000 };
      mockLedgerRepo.findOne.mockResolvedValue(paid);
      expect(await service.upsertLedgerForLateCancellationFee(cancelled, fee)).toBe(paid);
      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
    });

    it('gives a cancelled booking without a fee no line', async () => {
      mockBookingRepo.findOne.mockResolvedValue({ ...cancelled, cancellationFeeCents: 0 });
      expect(await service.createLedgerForPaymentReleased('late-cancel')).toBeNull();
      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('applyRefundDelta', () => {
    const manager = {
      getRepository: (entity: unknown) => entity === WelperPayoutLedger ? mockLedgerRepo : mockBookingPaymentRepo,
    } as unknown as EntityManager;
    it('recomputes promo refunds cumulatively and reverses full original earnings for a full refund', async () => {
      const ledger = { id: 'promo-ledger', discountCents: 7500, customerSubtotalCents: 5000, customerTotalCents: 5650, welperGrossCents: 10000, welperRefundCents: 0, welperNetCents: 10000, status: WelperPayoutLedgerStatus.PENDING };
      mockLedgerRepo.findOne.mockResolvedValue(ledger);
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 2825 }]);
      await service.applyRefundDelta('promo-booking', 2825, manager);
      expect(ledger.welperRefundCents).toBe(5000);
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 5650 }]);
      await service.applyRefundDelta('promo-booking', 2825, manager);
      expect(ledger.welperRefundCents).toBe(10000);
      expect(ledger.welperNetCents).toBe(0);
    });
    it('caps cumulative welper refund at welper gross', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({
        id: 'ledger-1',
        bookingId: 'booking-1',
        customerSubtotalCents: 12500,
        customerTotalCents: 14125,
        welperGrossCents: 10000,
        welperRefundCents: 9000,
        welperNetCents: 1000,
        status: WelperPayoutLedgerStatus.PENDING,
      });

      await service.applyRefundDelta('booking-1', 14125, manager);

      const saved = mockLedgerRepo.save.mock.calls[0]?.[0];
      expect(saved.welperRefundCents).toBe(10000);
      expect(saved.welperNetCents).toBe(0);
      expect(saved.status).toBe(WelperPayoutLedgerStatus.EXCLUDED);
    });
  });

  describe('restoreRefund', () => {
    const manager = {
      getRepository: (entity: unknown) => entity === WelperPayoutLedger ? mockLedgerRepo : mockBookingPaymentRepo,
    } as unknown as EntityManager;

    it('pays the Welper again after a counted full refund failed', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({
        id: 'ledger-1', bookingId: 'booking-1', discountCents: 0,
        customerSubtotalCents: 12500, customerTotalCents: 14125,
        welperGrossCents: 10000, welperRefundCents: 10000, welperNetCents: 0,
        status: WelperPayoutLedgerStatus.EXCLUDED, exclusionReason: 'fully_refunded', payoutBatchId: null,
      });
      // The payment total was already lowered: nothing is refunded any more.
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 0 }]);

      await service.restoreRefund('booking-1', manager);

      const saved = mockLedgerRepo.save.mock.calls[0]?.[0];
      expect(saved.welperRefundCents).toBe(0);
      expect(saved.welperNetCents).toBe(10000);
      expect(saved.status).toBe(WelperPayoutLedgerStatus.PENDING);
      expect(saved.exclusionReason).toBeNull();
    });

    it('keeps a line excluded for a dispute excluded while restoring its amount', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({
        id: 'ledger-1', bookingId: 'booking-1', discountCents: 0,
        customerSubtotalCents: 12500, customerTotalCents: 14125,
        welperGrossCents: 10000, welperRefundCents: 10000, welperNetCents: 0,
        status: WelperPayoutLedgerStatus.EXCLUDED, exclusionReason: 'dispute_open', payoutBatchId: null,
      });
      mockBookingPaymentRepo.find.mockResolvedValue([{ refundedAmountCents: 0 }]);

      await service.restoreRefund('booking-1', manager);

      const saved = mockLedgerRepo.save.mock.calls[0]?.[0];
      expect(saved.welperNetCents).toBe(10000);
      expect(saved.status).toBe(WelperPayoutLedgerStatus.EXCLUDED);
      expect(saved.exclusionReason).toBe('dispute_open');
    });

    it('leaves a transferred line for manual follow-up', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({
        id: 'ledger-1', bookingId: 'booking-1', status: WelperPayoutLedgerStatus.TRANSFERRED,
        welperGrossCents: 10000, welperRefundCents: 0, welperNetCents: 10000,
      });

      await service.restoreRefund('booking-1', manager);

      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('excludeForDispute', () => {
    it('returns batch id when detaching a scheduled line', async () => {
      mockLedgerRepo.findOne.mockResolvedValue({
        id: 'ledger-1',
        bookingId: 'booking-1',
        status: WelperPayoutLedgerStatus.SCHEDULED,
        payoutBatchId: 'batch-1',
      });

      const batchId = await service.excludeForDispute('booking-1');

      expect(batchId).toBe('batch-1');
      expect(mockLedgerRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: WelperPayoutLedgerStatus.EXCLUDED,
          exclusionReason: 'dispute_open',
          payoutBatchId: null,
        }),
      );
    });
  });

  describe('refreshPendingStripeFees', () => {
    it('reports recovered and still-pending ledger rows', async () => {
      mockLedgerRepo.find.mockResolvedValue([{ bookingId: 'booking-1' }, { bookingId: 'booking-2' }]);
      const refresh = jest
        .spyOn(service, 'createLedgerForPaymentReleased')
        .mockResolvedValueOnce({
          status: WelperPayoutLedgerStatus.PENDING,
          exclusionReason: null,
        } as WelperPayoutLedger)
        .mockResolvedValueOnce({
          status: WelperPayoutLedgerStatus.EXCLUDED,
          exclusionReason: STRIPE_FEE_PENDING_REASON,
        } as WelperPayoutLedger);

      await expect(service.refreshPendingStripeFees()).resolves.toEqual({
        scanned: 2,
        recovered: 1,
        stillPending: 1,
      });
      expect(refresh).toHaveBeenCalledTimes(2);
    });
  });
});
