import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { PayoutBatchService } from './payout-batch.service';
import { PayoutBatch } from './entities/payout-batch.entity';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import { WelperPayoutLedgerService } from './welper-payout-ledger.service';
import { StripeConnectService } from './stripe-connect.service';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { BookingRequest, BookingRequestStatus } from '../booking/entities/booking-request.entity';
import { PayoutBatchStatus, WelperPayoutLedgerStatus } from './entities/payout-ledger-status.enum';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import * as payoutEligibility from './payout-eligibility';
import { buildTransferIdempotencyKey } from './payout-idempotency.util';
import { StripeOperationsService } from './stripe-operations.service';
import { NotificationService } from '../notification/notification.service';

describe('PayoutBatchService', () => {
  let service: PayoutBatchService;
  const transfersCreate = jest.fn();

  const mockBatchRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((x) => ({ id: 'batch-1', ...x })),
    save: jest.fn(async (x) => x),
    update: jest.fn(),
    remove: jest.fn(),
  };
  const mockLedgerRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(async (x) => x),
    update: jest.fn(),
  };
  const mockWelperProfileRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
  };
  const mockUserRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
  };
  const mockBookingRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn().mockResolvedValue(0),
  };
  const mockLedgerService = {
    releaseScheduledLinesFromBatch: jest.fn(),
    refreshPendingStripeFees: jest.fn(),
  };
  const mockStripeConnect = {
    getAccountStatus: jest.fn().mockResolvedValue({ onboardingComplete: true, payoutsEnabled: true }),
    getStatus: jest.fn().mockResolvedValue({ onboardingComplete: true, payoutsEnabled: true }),
  };
  const mockStripeOperations = {
    syncTransfer: jest.fn().mockResolvedValue(undefined),
  };

  const scheduledLine = {
    id: 'l1',
    welperId: 'w1',
    bookingId: 'b1',
    customerId: 'c1',
    paymentReleasedAt: new Date('2026-06-01T12:00:00.000Z'),
    customerSubtotalCents: 12500,
    customerTaxCents: 1625,
    customerTotalCents: 14125,
    welperGrossCents: 10000,
    welperRefundCents: 0,
    welperNetCents: 10000,
    platformGrossCents: 2500,
    stripeFeeCents: 150,
    status: WelperPayoutLedgerStatus.SCHEDULED,
    exclusionReason: null,
    payoutBatchId: 'batch-1',
    stripeTransferId: null,
  };

  const mockDataSource = {
    transaction: jest.fn(),
  };

  const txLedgerUpdate = jest.fn();

  function mockApproveTransaction(
    lines = [scheduledLine],
    payoutDate = '2026-06-08',
    bookingRow: { id: string; status: BookingRequestStatus; cancellationFeeCents?: number } = {
      id: 'b1',
      status: BookingRequestStatus.PAYMENT_RELEASED,
    },
    reviewLines = lines,
  ) {
    mockDataSource.transaction.mockImplementation(async (fn) =>
      fn({
        getRepository: jest.fn((entity) => {
          if (entity === PayoutBatch) {
            return {
              findOne: jest.fn().mockResolvedValue({
                id: 'batch-1',
                status: PayoutBatchStatus.REVIEW,
                payoutDate,
              }),
              save: jest.fn(async (x) => x),
            };
          }
          if (entity === WelperPayoutLedger) {
            return {
              find: jest.fn().mockResolvedValue(reviewLines),
              findOne: jest.fn(),
              save: jest.fn(async (line) => line),
              update: txLedgerUpdate,
              createQueryBuilder: jest.fn(() => ({
                setLock: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                orderBy: jest.fn().mockReturnThis(),
                getMany: jest.fn().mockResolvedValue(lines),
              })),
            };
          }
          if (entity === BookingRequest) {
            return {
              findOne: jest.fn().mockResolvedValue(bookingRow),
              createQueryBuilder: jest.fn(() => ({
                setLock: jest.fn().mockReturnThis(),
                where: jest.fn().mockReturnThis(),
                orderBy: jest.fn().mockReturnThis(),
                getMany: jest.fn().mockResolvedValue([bookingRow]),
              })),
            };
          }
          return {};
        }),
      }),
    );
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    scheduledLine.status = WelperPayoutLedgerStatus.SCHEDULED;
    scheduledLine.stripeTransferId = null;
    scheduledLine.payoutBatchId = 'batch-1';
    jest.spyOn(payoutEligibility, 'isPayoutDateReached').mockReturnValue(true);
    transfersCreate.mockResolvedValue({ id: 'tr_test_1' });
    mockStripeConnect.getStatus.mockResolvedValue({
      onboardingComplete: true,
      payoutsEnabled: true,
    });

    mockUserRepo.find.mockResolvedValue([{ id: 'w1', email: 'welper@test.com' }]);
    mockWelperProfileRepo.find.mockResolvedValue([
      {
        welperId: 'w1',
        stripeConnectAccountId: 'acct_real_123',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      },
    ]);
    mockBookingRepo.find.mockResolvedValue([{ id: 'b1', status: BookingRequestStatus.PAYMENT_RELEASED }]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PayoutBatchService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((k: string) => (k === 'STRIPE_SECRET_KEY' ? 'sk_test' : undefined)),
          },
        },
        { provide: DataSource, useValue: mockDataSource },
        { provide: getRepositoryToken(PayoutBatch), useValue: mockBatchRepo },
        {
          provide: getRepositoryToken(WelperPayoutLedger),
          useValue: mockLedgerRepo,
        },
        {
          provide: getRepositoryToken(WelperProfile),
          useValue: mockWelperProfileRepo,
        },
        { provide: getRepositoryToken(UserAccount), useValue: mockUserRepo },
        {
          provide: getRepositoryToken(BookingRequest),
          useValue: mockBookingRepo,
        },
        { provide: WelperPayoutLedgerService, useValue: mockLedgerService },
        { provide: StripeConnectService, useValue: mockStripeConnect },
        { provide: StripeOperationsService, useValue: mockStripeOperations },
        {
          provide: NotificationService,
          useValue: {
            resolveLocaleForUser: jest.fn().mockResolvedValue('en'),
            emitForUser: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    service = module.get(PayoutBatchService);
    (service as unknown as { stripe: { transfers: { create: jest.Mock } } }).stripe = {
      transfers: { create: transfersCreate },
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function approveReviewedBatch() {
    const review = await service.getBatchReview('batch-1', { liveConnectCheck: true });
    return service.approveAndExecute('batch-1', 'admin-1', review.reviewKey);
  }

  describe('approveAndExecute', () => {
    it('rejects changes to a reviewed destination even with the same total', async () => {
      mockBatchRepo.findOne.mockResolvedValue({ id: 'batch-1', status: PayoutBatchStatus.REVIEW, payoutDate: '2026-06-08' });
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      const review = await service.getBatchReview('batch-1', { liveConnectCheck: true });
      mockWelperProfileRepo.find.mockResolvedValue([{
        welperId: 'w1', stripeConnectAccountId: 'acct_other', payoutMethodChoice: PayoutMethodChoice.STRIPE,
      }]);
      await expect(service.approveAndExecute('batch-1', 'admin-1', review.reviewKey)).rejects.toThrow(/destinations changed/);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('rejects a ledger amount changed under the approval lock', async () => {
      mockBatchRepo.findOne.mockResolvedValue({ id: 'batch-1', status: PayoutBatchStatus.REVIEW, payoutDate: '2026-06-08' });
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      const review = await service.getBatchReview('batch-1', { liveConnectCheck: true });
      expect(review.readyCents).toBe(10000);
      mockApproveTransaction([{ ...scheduledLine, welperNetCents: 9999 }]);
      await expect(service.approveAndExecute('batch-1', 'admin-1', review.reviewKey)).rejects.toThrow(/lines changed/);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('rechecks the date under lock if another admin moves the batch into the future', async () => {
      jest.spyOn(payoutEligibility, 'isPayoutDateReached')
        .mockReturnValueOnce(true).mockReturnValueOnce(false);
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1', status: PayoutBatchStatus.REVIEW, payoutDate: '2026-10-12',
      });
      mockApproveTransaction([scheduledLine], '2026-10-19');
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);

      await expect(approveReviewedBatch()).rejects.toThrow(/2026-10-19/);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('rejects when the payout date has not been reached', async () => {
      jest.spyOn(payoutEligibility, 'isPayoutDateReached').mockReturnValue(false);
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: payoutEligibility.getUpcomingPayoutDate(),
      });
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);

      await expect(approveReviewedBatch()).rejects.toBeInstanceOf(BadRequestException);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('rejects a payout line before the 24-hour hold has elapsed', async () => {
      const payoutDate = payoutEligibility.getUpcomingPayoutDate();
      const recentLine = {
        ...scheduledLine,
        paymentReleasedAt: new Date(Date.now() - 23 * 60 * 60 * 1000),
      };
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate,
      });
      mockApproveTransaction([recentLine], payoutDate);
      mockLedgerRepo.find.mockResolvedValue([recentLine]);

      await expect(approveReviewedBatch()).rejects.toThrow(/24-hour hold/);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('pays the welpers who can be paid and leaves the others pending for the next batch', async () => {
      const blockedLine = {
        ...scheduledLine,
        id: 'l2',
        bookingId: 'b2',
        welperId: 'w2',
        welperNetCents: 4000,
      };
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      // The review sees both welpers; after the blocked one is detached only w1's line is left.
      mockLedgerRepo.find.mockResolvedValueOnce([scheduledLine, blockedLine])
        .mockResolvedValueOnce([scheduledLine, blockedLine]).mockResolvedValue([scheduledLine]);
      mockApproveTransaction([scheduledLine], undefined, undefined, [scheduledLine, blockedLine]);
      mockUserRepo.find.mockResolvedValue([
        { id: 'w1', email: 'welper@test.com' },
        { id: 'w2', email: 'blocked@test.com' },
      ]);
      const profiles = ['w1', 'w2'].map((welperId) => ({
        welperId,
        stripeConnectAccountId: `acct_real_${welperId}`,
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      }));
      mockWelperProfileRepo.find.mockResolvedValue(profiles);
      mockWelperProfileRepo.findOne.mockResolvedValue(profiles[0]);
      mockStripeConnect.getStatus.mockImplementation(async (welperId: string) => ({
        onboardingComplete: true,
        payoutsEnabled: welperId !== 'w2',
      }));

      await approveReviewedBatch();

      expect(txLedgerUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ payoutBatchId: 'batch-1', status: WelperPayoutLedgerStatus.SCHEDULED }),
        { status: WelperPayoutLedgerStatus.PENDING, payoutBatchId: null },
      );
      expect(transfersCreate).toHaveBeenCalledTimes(1);
      expect(transfersCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 10000, destination: 'acct_real_w1' }),
        expect.anything(),
      );
      expect(mockBatchRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PayoutBatchStatus.COMPLETED,
          welperCount: 1,
          totalWelperNetCents: 10000,
          executionSummary: expect.objectContaining({
            leftOut: [{ welperId: 'w2', amountCents: 4000, reason: 'payouts_not_enabled' }],
          }),
        }),
      );
    });

    it('rejects when no welper in the batch has a Connect account', async () => {
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      mockApproveTransaction();
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      mockWelperProfileRepo.findOne.mockResolvedValue({
        welperId: 'w1',
        stripeConnectAccountId: null,
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      });
      mockWelperProfileRepo.find.mockResolvedValue([
        {
          welperId: 'w1',
          stripeConnectAccountId: null,
          payoutMethodChoice: PayoutMethodChoice.STRIPE,
        },
      ]);
      mockStripeConnect.getStatus.mockResolvedValue({
        onboardingComplete: false,
        payoutsEnabled: false,
      });

      await expect(approveReviewedBatch()).rejects.toBeInstanceOf(BadRequestException);
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('rejects when the only welper has payouts disabled, and detaches nothing', async () => {
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      mockApproveTransaction();
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      mockStripeConnect.getStatus.mockResolvedValue({
        onboardingComplete: true,
        payoutsEnabled: false,
      });

      await expect(approveReviewedBatch()).rejects.toThrow(/None of the 1 welper/);
      expect(txLedgerUpdate).not.toHaveBeenCalled();
    });

    it('creates Stripe transfers per welper when Connect-ready', async () => {
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      mockApproveTransaction();
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      mockWelperProfileRepo.findOne.mockResolvedValue({
        welperId: 'w1',
        stripeConnectAccountId: 'acct_real_123',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      });
      mockBookingRepo.count.mockResolvedValue(0);

      const review = await service.getBatchReview('batch-1', { liveConnectCheck: true });
      expect(review.readyCents).toBe(10000);
      const result = await service.approveAndExecute('batch-1', 'admin-1', review.reviewKey);

      expect(transfersCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 10000,
          currency: 'cad',
          destination: 'acct_real_123',
          transfer_group: 'batch-1',
        }),
        expect.objectContaining({
          idempotencyKey: buildTransferIdempotencyKey('w1', ['l1']),
        }),
      );
      expect(result.welpers[0]?.welperNetCents).toBe(10000);
      expect(result.welpers[0]?.lines[0]?.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
      // Progress is on record before the batch is closed, so an interrupted run can be resumed.
      expect(mockBatchRepo.update).toHaveBeenCalledWith(
        'batch-1',
        expect.objectContaining({
          executionSummary: {
            destinations: { w1: 'acct_real_123' },
            approvedCents: { w1: 10000 },
            transfers: [{ welperId: 'w1', amountCents: 10000, transferId: 'tr_test_1' }],
          },
        }),
      );
    });

    it('requires a fresh review after the date changes, even for a missed Monday', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-10-13T16:00:00Z'));
      jest.spyOn(payoutEligibility, 'isPayoutDateReached').mockRestore();
      try {
        // Simulate another admin correcting the date between reads.
        mockBatchRepo.findOne.mockResolvedValue({
          id: 'batch-1', status: PayoutBatchStatus.REVIEW, payoutDate: '2026-10-05',
        });
        mockApproveTransaction([scheduledLine], '2026-10-12');
        mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
        mockWelperProfileRepo.findOne.mockResolvedValue({ stripeConnectAccountId: 'acct_real_123', payoutMethodChoice: PayoutMethodChoice.STRIPE });

        await expect(approveReviewedBatch()).rejects.toThrow(/changed during approval/);
        expect(transfersCreate).not.toHaveBeenCalled();

        // The new date is eligible once the operator has explicitly reviewed it.
        mockBatchRepo.findOne.mockResolvedValue({
          id: 'batch-1', status: PayoutBatchStatus.REVIEW, payoutDate: '2026-10-12',
        });
        await approveReviewedBatch();

        expect(transfersCreate).toHaveBeenCalledTimes(1);
        expect(mockBatchRepo.save).toHaveBeenCalledWith(expect.objectContaining({
          payoutDate: '2026-10-12', status: PayoutBatchStatus.COMPLETED,
        }));
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not transfer when a dispute wins the booking lock first', async () => {
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      mockApproveTransaction();
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      mockWelperProfileRepo.findOne.mockResolvedValue({
        welperId: 'w1',
        stripeConnectAccountId: 'acct_real_123',
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      });

      const originalTransaction = mockDataSource.transaction.getMockImplementation()!;
      let transactionNumber = 0;
      mockDataSource.transaction.mockImplementation(async (fn) => {
        transactionNumber += 1;
        if (transactionNumber === 1) {
          return originalTransaction(fn);
        }
        return fn({
          getRepository: jest.fn((entity) => {
            if (entity === BookingRequest) {
              return {
                createQueryBuilder: jest.fn(() => ({
                  setLock: jest.fn().mockReturnThis(),
                  where: jest.fn().mockReturnThis(),
                  orderBy: jest.fn().mockReturnThis(),
                  getMany: jest.fn().mockResolvedValue([{ id: 'b1', status: BookingRequestStatus.DISPUTED }]),
                })),
              };
            }
            if (entity === WelperPayoutLedger) {
              return {
                createQueryBuilder: jest.fn(() => ({
                  setLock: jest.fn().mockReturnThis(),
                  where: jest.fn().mockReturnThis(),
                  orderBy: jest.fn().mockReturnThis(),
                  getMany: jest.fn().mockResolvedValue([scheduledLine]),
                })),
              };
            }
            return {};
          }),
        });
      });

      const result = await approveReviewedBatch();

      expect(transfersCreate).not.toHaveBeenCalled();
      expect(result.status).toBeDefined();
      expect(mockLedgerRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ welperId: 'w1' }),
        expect.objectContaining({ status: WelperPayoutLedgerStatus.FAILED }),
      );
    });
  });

  describe('late cancellation fee lines', () => {
    beforeEach(() => {
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        status: PayoutBatchStatus.REVIEW,
        payoutDate: '2026-06-08',
      });
      mockLedgerRepo.find.mockResolvedValue([scheduledLine]);
      mockWelperProfileRepo.findOne.mockResolvedValue({ welperId: 'w1', stripeConnectAccountId: 'acct_real_123', payoutMethodChoice: PayoutMethodChoice.STRIPE });
    });

    it('transfers the welper share of a captured late fee on a cancelled booking', async () => {
      mockApproveTransaction([scheduledLine], '2026-06-08', {
        id: 'b1',
        status: BookingRequestStatus.CANCELLED,
        cancellationFeeCents: 5650,
      });

      await approveReviewedBatch();

      expect(transfersCreate).toHaveBeenCalledTimes(1);
      expect(scheduledLine.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
    });

    it('still refuses a cancelled booking that has no captured fee', async () => {
      mockApproveTransaction([scheduledLine], '2026-06-08', {
        id: 'b1',
        status: BookingRequestStatus.CANCELLED,
        cancellationFeeCents: 0,
      });

      await approveReviewedBatch();

      expect(transfersCreate).not.toHaveBeenCalled();
      expect(mockLedgerRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ welperId: 'w1' }),
        expect.objectContaining({ status: WelperPayoutLedgerStatus.FAILED }),
      );
    });
  });

  describe('resumeExecution', () => {
    const transfersList = jest.fn();
    const LONG_AGO = new Date(Date.now() - 60 * 60 * 1000);
    const paidLine = {
      ...scheduledLine,
      id: 'l0',
      welperId: 'w0',
      bookingId: 'b0',
      welperNetCents: 5000,
      status: WelperPayoutLedgerStatus.TRANSFERRED,
      stripeTransferId: 'tr_first_run',
    };
    let txBatchUpdate: jest.Mock;

    function stuckBatch(overrides: Partial<PayoutBatch> = {}): PayoutBatch {
      return {
        id: 'batch-1',
        status: PayoutBatchStatus.EXECUTING,
        payoutDate: '2026-06-08',
        updatedAt: LONG_AGO,
        executionSummary: null,
        ...overrides,
      } as PayoutBatch;
    }

    function stripeHolds(transfers: unknown[]) {
      transfersList.mockImplementation(() =>
        (async function* () {
          for (const transfer of transfers) yield transfer;
        })(),
      );
    }

    /** Every transaction sees the same locked batch and the lines still open. */
    function mockResumeTransaction(batch: PayoutBatch, remaining = [scheduledLine]) {
      txBatchUpdate = jest.fn();
      mockDataSource.transaction.mockImplementation(async (fn) =>
        fn({
          getRepository: jest.fn((entity) => {
            if (entity === PayoutBatch) {
              return { findOne: jest.fn().mockResolvedValue({ ...batch }), update: txBatchUpdate };
            }
            if (entity === WelperPayoutLedger) {
              return {
                find: jest.fn().mockResolvedValue(remaining),
                save: jest.fn(async (line) => line),
                createQueryBuilder: jest.fn(() => ({
                  setLock: jest.fn().mockReturnThis(),
                  where: jest.fn().mockReturnThis(),
                  orderBy: jest.fn().mockReturnThis(),
                  getMany: jest.fn().mockResolvedValue(remaining),
                })),
              };
            }
            if (entity === BookingRequest) {
              return {
                createQueryBuilder: jest.fn(() => ({
                  setLock: jest.fn().mockReturnThis(),
                  where: jest.fn().mockReturnThis(),
                  orderBy: jest.fn().mockReturnThis(),
                  getMany: jest.fn().mockResolvedValue([{ id: 'b1', status: BookingRequestStatus.PAYMENT_RELEASED }]),
                })),
              };
            }
            return {};
          }),
        }),
      );
    }

    const savedBatch = () => mockBatchRepo.save.mock.calls.at(-1)?.[0] as PayoutBatch;
    const savedTransfers = () =>
      (savedBatch().executionSummary as { transfers: Array<Record<string, unknown>> }).transfers;

    beforeEach(() => {
      transfersList.mockReset();
      stripeHolds([]);
      (service as unknown as { stripe: unknown }).stripe = {
        transfers: { create: transfersCreate, list: transfersList },
      };
      mockWelperProfileRepo.findOne.mockResolvedValue({ welperId: 'w1', stripeConnectAccountId: 'acct_real_123', payoutMethodChoice: PayoutMethodChoice.STRIPE });
      mockLedgerRepo.find.mockResolvedValue([paidLine, scheduledLine]);
    });

    it.each([
      { amount: 9000, account: 'acct_real_123', error: 'amount_changed' },
      { amount: 10000, account: 'acct_other', error: 'destination_changed' },
    ])('blocks a changed payment on resume ($error)', async ({ amount, account, error }) => {
      const batch = stuckBatch({ executionSummary: { approvedCents: { w1: amount }, destinations: { w1: account } } });
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);
      await service.resumeExecution('batch-1', 'admin-1');
      expect(transfersCreate).not.toHaveBeenCalled();
      expect(savedTransfers()).toContainEqual(expect.objectContaining({ welperId: 'w1', error }));
    });

    it('does not send a new transfer when payouts were disabled after approval', async () => {
      const batch = stuckBatch();
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);
      mockStripeConnect.getAccountStatus.mockResolvedValueOnce({ onboardingComplete: true, payoutsEnabled: false });

      await service.resumeExecution('batch-1', 'admin-1');

      expect(transfersCreate).not.toHaveBeenCalled();
      expect(mockStripeConnect.getAccountStatus).toHaveBeenCalledWith('acct_real_123');
      expect(savedTransfers()).toContainEqual(expect.objectContaining({ welperId: 'w1', error: 'payouts_disabled' }));
    });

    it('refuses a batch that is not executing', async () => {
      mockBatchRepo.findOne.mockResolvedValue(stuckBatch({ status: PayoutBatchStatus.REVIEW }));

      await expect(service.resumeExecution('batch-1', 'admin-1')).rejects.toThrow(/only a batch left in executing/);
      expect(transfersList).not.toHaveBeenCalled();
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
    });

    it('refuses while the run still shows recent progress', async () => {
      mockBatchRepo.findOne.mockResolvedValue(stuckBatch({ updatedAt: new Date(Date.now() - 2 * 60 * 1000) }));

      await expect(service.resumeExecution('batch-1', 'admin-1')).rejects.toThrow(/still running/);
      expect(transfersList).not.toHaveBeenCalled();
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('refuses a second resume that loses the race for the batch lock', async () => {
      mockBatchRepo.findOne.mockResolvedValue(stuckBatch());
      // Under the lock the batch already shows the other resume's fresh claim.
      mockResumeTransaction(stuckBatch({ updatedAt: new Date() }));

      await expect(service.resumeExecution('batch-1', 'admin-1')).rejects.toThrow(/still running/);
      expect(txBatchUpdate).not.toHaveBeenCalled();
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('changes nothing when Stripe cannot be asked for existing transfers', async () => {
      mockBatchRepo.findOne.mockResolvedValue(stuckBatch());
      transfersList.mockImplementation(() => {
        throw new Error('network down');
      });

      await expect(service.resumeExecution('batch-1', 'admin-1')).rejects.toThrow(/Could not check Stripe/);
      expect(mockDataSource.transaction).not.toHaveBeenCalled();
      expect(transfersCreate).not.toHaveBeenCalled();
    });

    it('pays only the welpers without a transfer and completes the batch', async () => {
      const batch = stuckBatch({
        executionSummary: { transfers: [{ welperId: 'w0', amountCents: 5000, transferId: 'tr_first_run' }] },
      });
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);

      await service.resumeExecution('batch-1', 'admin-1');

      expect(transfersList).toHaveBeenCalledWith(expect.objectContaining({ transfer_group: 'batch-1' }));
      expect(txBatchUpdate).toHaveBeenCalledWith(
        'batch-1',
        expect.objectContaining({
          executionSummary: expect.objectContaining({ resumes: [expect.objectContaining({ by: 'admin-1' })] }),
        }),
      );
      expect(transfersCreate).toHaveBeenCalledTimes(1);
      expect(transfersCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 10000, destination: 'acct_real_123', transfer_group: 'batch-1' }),
        expect.objectContaining({ idempotencyKey: buildTransferIdempotencyKey('w1', ['l1']) }),
      );
      expect(savedBatch().status).toBe(PayoutBatchStatus.COMPLETED);
      expect(savedTransfers()).toEqual([
        { welperId: 'w0', amountCents: 5000, transferId: 'tr_first_run' },
        { welperId: 'w1', amountCents: 10000, transferId: 'tr_test_1' },
      ]);
    });

    it('counts welpers an older run paid without leaving a summary', async () => {
      const batch = stuckBatch();
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);

      await service.resumeExecution('batch-1', 'admin-1');

      expect(savedBatch().status).toBe(PayoutBatchStatus.COMPLETED);
      expect(savedTransfers()).toEqual(
        expect.arrayContaining([
          { welperId: 'w0', amountCents: 5000, transferId: 'tr_first_run' },
          { welperId: 'w1', amountCents: 10000, transferId: 'tr_test_1' },
        ]),
      );
    });

    it('records a transfer Stripe already made instead of sending it again', async () => {
      const batch = stuckBatch();
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);
      const existing = { id: 'tr_existing', amount: 10000, reversed: false, metadata: { welperId: 'w1' } };
      stripeHolds([existing]);

      await service.resumeExecution('batch-1', 'admin-1');

      expect(transfersCreate).not.toHaveBeenCalled();
      expect(scheduledLine.status).toBe(WelperPayoutLedgerStatus.TRANSFERRED);
      expect(scheduledLine.stripeTransferId).toBe('tr_existing');
      expect(mockStripeConnect.getAccountStatus).not.toHaveBeenCalled();
      expect(mockStripeOperations.syncTransfer).toHaveBeenCalledWith(existing);
      expect(savedBatch().status).toBe(PayoutBatchStatus.COMPLETED);
      expect(savedTransfers()).toContainEqual({
        welperId: 'w1',
        amountCents: 10000,
        transferId: 'tr_existing',
        adopted: true,
      });
    });

    it('flags an existing transfer whose amount differs, and still does not pay again', async () => {
      const batch = stuckBatch();
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);
      stripeHolds([{ id: 'tr_existing', amount: 12500, reversed: false, metadata: { welperId: 'w1' } }]);

      await service.resumeExecution('batch-1', 'admin-1');

      expect(transfersCreate).not.toHaveBeenCalled();
      expect(savedTransfers()).toContainEqual(
        expect.objectContaining({ welperId: 'w1', transferId: 'tr_existing', adopted: true, note: 'amount_mismatch' }),
      );
    });

    it('ends partial when a resumed transfer fails after earlier ones succeeded', async () => {
      const batch = stuckBatch({
        executionSummary: { transfers: [{ welperId: 'w0', amountCents: 5000, transferId: 'tr_first_run' }] },
      });
      mockBatchRepo.findOne.mockResolvedValue(batch);
      mockResumeTransaction(batch);
      transfersCreate.mockRejectedValue(new Error('insufficient platform balance'));

      await service.resumeExecution('batch-1', 'admin-1');

      expect(mockLedgerRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ welperId: 'w1', payoutBatchId: 'batch-1' }),
        expect.objectContaining({ status: WelperPayoutLedgerStatus.FAILED }),
      );
      expect(savedBatch().status).toBe(PayoutBatchStatus.PARTIAL);
      expect(savedTransfers()).toContainEqual(
        expect.objectContaining({ welperId: 'w1', error: 'insufficient platform balance' }),
      );
    });

    it('reports a batch as resumable only once the run has stalled', async () => {
      mockBatchRepo.findOne.mockResolvedValue(stuckBatch());
      expect((await service.getBatchReview('batch-1')).resumable).toBe(true);

      mockBatchRepo.findOne.mockResolvedValue(stuckBatch({ updatedAt: new Date() }));
      expect((await service.getBatchReview('batch-1')).resumable).toBe(false);

      mockBatchRepo.findOne.mockResolvedValue(stuckBatch({ status: PayoutBatchStatus.PARTIAL }));
      expect((await service.getBatchReview('batch-1')).resumable).toBe(false);
    });
  });

  describe('changePayoutDate', () => {
    let batch: PayoutBatch;
    let lines: typeof scheduledLine[];
    let txBatchRepo: { findOne: jest.Mock; save: jest.Mock };
    let txBookingRepo: { find: jest.Mock };

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-10-13T16:00:00Z'));
      batch = {
        id: 'batch-1', payoutDate: '2026-10-19', status: PayoutBatchStatus.REVIEW,
        approvedAt: null, approvedBy: null, executedAt: null, executionSummary: null,
        totalWelperNetCents: 10000, bookingCount: 1,
      } as PayoutBatch;
      lines = [{ ...scheduledLine, paymentReleasedAt: new Date('2026-10-11T03:59:00Z') }];
      txBatchRepo = {
        findOne: jest.fn(async ({ where }) => typeof where.id === 'string' ? batch : null),
        save: jest.fn(async (value) => value),
      };
      txBookingRepo = { find: jest.fn().mockResolvedValue([
        { id: 'b1', status: BookingRequestStatus.PAYMENT_RELEASED },
      ]) };
      mockDataSource.transaction.mockImplementation(async (fn) => fn({
        query: jest.fn().mockResolvedValue([]),
        getRepository: (entity: unknown) => {
          if (entity === PayoutBatch) return txBatchRepo;
          if (entity === WelperPayoutLedger) return { find: jest.fn(async () => lines) };
          if (entity === BookingRequest) return txBookingRepo;
        },
      }));
      jest.spyOn(service, 'getBatchReview').mockImplementation(async () => ({
        ...batch, welpers: [],
      } as unknown as Awaited<ReturnType<PayoutBatchService['getBatchReview']>>));
    });

    afterEach(() => {
      jest.useRealTimers();
      expect(transfersCreate).not.toHaveBeenCalled();
      expect(mockLedgerRepo.save).not.toHaveBeenCalled();
      expect(mockLedgerRepo.update).not.toHaveBeenCalled();
    });

    it('moves October 19 to October 12, retaining the batch, bookings, and amounts', async () => {
      const originalLines = structuredClone(lines);
      const result = await service.changePayoutDate('batch-1', '2026-10-12');
      expect(result.previousPayoutDate).toBe('2026-10-19');
      expect(result.batch).toMatchObject({
        id: 'batch-1', payoutDate: '2026-10-12', totalWelperNetCents: 10000, bookingCount: 1,
      });
      expect(lines).toEqual(originalLines);
      expect(txBatchRepo.save).toHaveBeenCalledTimes(1);
    });

    it.each(['2026-10-13', '2026-10-26', '2026-02-30', 'bad-date'])('rejects invalid date %s', async (date) => {
      await expect(service.changePayoutDate('batch-1', date)).rejects.toBeInstanceOf(BadRequestException);
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it.each([
      PayoutBatchStatus.APPROVED, PayoutBatchStatus.EXECUTING, PayoutBatchStatus.COMPLETED,
      PayoutBatchStatus.PARTIAL, PayoutBatchStatus.FAILED,
    ])('rejects a %s batch', async (status) => {
      batch.status = status;
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/unexecuted review/);
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it.each(['approvedAt', 'executedAt', 'approvedBy', 'executionSummary'] as const)(
      'rejects review batches with execution evidence in %s', async (field) => {
        Object.assign(batch, { [field]: field === 'executionSummary' ? { transfers: [] } : 'recorded' });
        await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/unexecuted review/);
        expect(txBatchRepo.save).not.toHaveBeenCalled();
      },
    );

    it('rejects a conflicting active batch at the destination date', async () => {
      txBatchRepo.findOne.mockResolvedValueOnce(batch).mockResolvedValueOnce({ id: 'batch-2', status: 'review' });
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/batch-2 already uses/);
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it('identifies bookings released after the selected Monday without changing the date', async () => {
      lines[0].paymentReleasedAt = new Date('2026-10-13T04:00:00Z');
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/Booking b1: payment was released after/);
      expect(batch.payoutDate).toBe('2026-10-19');
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it('uses Toronto release dates and accepts exactly 24 elapsed hours', async () => {
      // 01:00 UTC Tuesday is still Monday in Toronto.
      jest.setSystemTime(new Date('2026-10-14T01:00:00Z'));
      lines[0].paymentReleasedAt = new Date('2026-10-13T01:00:00Z');
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).resolves.toBeDefined();
    });

    it('rejects a payment one millisecond before the 24-hour hold expires', async () => {
      lines[0].paymentReleasedAt = new Date('2026-10-12T16:00:00.001Z');
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/Booking b1: has not completed the 24-hour hold/);
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it.each([
      { stripeTransferId: 'tr_already_sent' },
      { status: WelperPayoutLedgerStatus.TRANSFERRED },
      { status: WelperPayoutLedgerStatus.EXCLUDED },
      { exclusionReason: 'stripe_tax_pending' },
      { exclusionReason: 'stripe_fee_pending' },
      { welperNetCents: 0 },
    ])('rejects an unsafe attached ledger line: %j', async (changes) => {
      Object.assign(lines[0], changes);
      await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/Booking b1:/);
      expect(txBatchRepo.save).not.toHaveBeenCalled();
    });

    it.each([BookingRequestStatus.DISPUTED, BookingRequestStatus.CANCELLED, undefined])(
      'rejects disputed, cancelled, or missing bookings (%s)', async (status) => {
        txBookingRepo.find.mockResolvedValue(status ? [{ id: 'b1', status }] : []);
        await expect(service.changePayoutDate('batch-1', '2026-10-12')).rejects.toThrow(/Booking b1: is disputed, missing, or no longer payable/);
        expect(txBatchRepo.save).not.toHaveBeenCalled();
      },
    );
  });

  describe('getUpcomingPreview', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-10-13T16:00:00Z'));
      mockBatchRepo.findOne.mockResolvedValue(null);
      mockLedgerRepo.find.mockReset().mockResolvedValue([]);
    });
    afterEach(() => jest.useRealTimers());

    it('defaults to next Monday, but supports previewing a missed Monday', async () => {
      expect((await service.getUpcomingPreview()).payoutDate).toBe('2026-10-19');
      expect((await service.getUpcomingPreview('2026-10-12')).payoutDate).toBe('2026-10-12');
    });

    it('returns the existing review batch for the selected date', async () => {
      mockBatchRepo.findOne.mockResolvedValue({ id: 'missed-batch', status: PayoutBatchStatus.REVIEW });
      jest.spyOn(service, 'getBatchReview').mockResolvedValue({
        bookingCount: 1, welperCount: 1, totalWelperNetCents: 10000, welpers: [],
      } as unknown as Awaited<ReturnType<PayoutBatchService['getBatchReview']>>);
      expect(await service.getUpcomingPreview('2026-10-12')).toMatchObject({
        payoutDate: '2026-10-12', existingBatchId: 'missed-batch', eligiblePendingCount: 1,
      });
      expect(mockLedgerRepo.find).not.toHaveBeenCalled();
    });

    it('rejects a non-Monday preview', async () => {
      await expect(service.getUpcomingPreview('2026-10-13')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('buildDraftBatch', () => {
    it('schedules eligible pending ledger lines', async () => {
      const monday = '2026-06-08';
      const txBatchRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((x) => ({ id: 'batch-1', ...x })),
        save: jest.fn(async (x) => x),
        remove: jest.fn(),
      };
      const txLedgerRepo = {
        update: jest.fn().mockResolvedValue(undefined),
        findOne: jest.fn(),
        save: jest.fn(async (x) => x),
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockReturnThis(),
          getMany: jest.fn().mockResolvedValue([
            {
              id: 'l1',
              welperId: 'w1',
              bookingId: 'b1',
              customerId: 'c1',
              paymentReleasedAt: new Date('2026-05-20T12:00:00.000Z'),
              customerSubtotalCents: 6250,
              customerTaxCents: 813,
              customerTotalCents: 7063,
              welperGrossCents: 5000,
              welperRefundCents: 0,
              welperNetCents: 5000,
              platformGrossCents: 1250,
              stripeFeeCents: 80,
              status: WelperPayoutLedgerStatus.PENDING,
              exclusionReason: null,
            },
          ]),
        })),
      };
      const txBookingRepo = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getMany: jest.fn().mockResolvedValue([
            {
              id: 'b1',
              status: BookingRequestStatus.PAYMENT_RELEASED,
            },
          ]),
        })),
      };

      mockDataSource.transaction.mockImplementation(async (fn) =>
        fn({
          query: jest.fn().mockResolvedValue([]),
          update: jest.fn().mockResolvedValue(undefined),
          getRepository: jest.fn((entity) => {
            if (entity === PayoutBatch) return txBatchRepo;
            if (entity === WelperPayoutLedger) return txLedgerRepo;
            if (entity === BookingRequest) return txBookingRepo;
            return {};
          }),
        }),
      );

      const line = {
        id: 'l1',
        welperId: 'w1',
        bookingId: 'b1',
        customerId: 'c1',
        paymentReleasedAt: new Date('2026-05-20T12:00:00.000Z'),
        customerSubtotalCents: 6250,
        customerTaxCents: 813,
        customerTotalCents: 7063,
        welperGrossCents: 5000,
        welperRefundCents: 0,
        welperNetCents: 5000,
        platformGrossCents: 1250,
        stripeFeeCents: 80,
        status: WelperPayoutLedgerStatus.PENDING,
        exclusionReason: null,
      };
      mockLedgerRepo.find.mockResolvedValue([line]);
      mockBookingRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BookingRequestStatus.PAYMENT_RELEASED,
      });
      mockBatchRepo.findOne.mockResolvedValue({
        id: 'batch-1',
        payoutDate: monday,
        status: PayoutBatchStatus.REVIEW,
        bookingCount: 1,
        welperCount: 1,
        totalWelperNetCents: 5000,
        totalPlatformGrossCents: 1250,
        totalStripeFeeCents: 80,
        totalCustomerCapturedCents: 7000,
        executionSummary: null,
        approvedBy: null,
        approvedAt: null,
        executedAt: null,
      });
      mockLedgerRepo.find.mockImplementation(async (opts) => {
        if (opts?.where?.payoutBatchId === 'batch-1') {
          return [
            {
              ...line,
              status: WelperPayoutLedgerStatus.SCHEDULED,
              payoutBatchId: 'batch-1',
            },
          ];
        }
        return [line];
      });

      mockUserRepo.find.mockResolvedValue([{ id: 'w1', email: 'welper@test.com' }]);
      mockWelperProfileRepo.find.mockResolvedValue([
        {
          welperId: 'w1',
          stripeConnectAccountId: 'acct_1',
          payoutMethodChoice: PayoutMethodChoice.STRIPE,
        },
      ]);

      // Pending Stripe fees are refreshed first; a failure there must not block the build.
      mockLedgerService.refreshPendingStripeFees.mockRejectedValueOnce(new Error('stripe is down'));

      const result = await service.buildDraftBatch(monday);

      expect(mockLedgerService.refreshPendingStripeFees).toHaveBeenCalledTimes(1);
      expect(result.id).toBe('batch-1');

      expect(txBatchRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PayoutBatchStatus.REVIEW,
          bookingCount: 1,
        }),
      );
      expect(txLedgerRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: WelperPayoutLedgerStatus.SCHEDULED,
          payoutBatchId: 'batch-1',
        }),
      );
    });

    it('rejects non-Monday payout dates', async () => {
      await expect(service.buildDraftBatch('2026-06-06')).rejects.toBeInstanceOf(BadRequestException);
      expect(mockLedgerService.refreshPendingStripeFees).not.toHaveBeenCalled();
    });
  });

  it('delegates manual Stripe fee refresh to the payout ledger service', async () => {
    mockLedgerService.refreshPendingStripeFees.mockResolvedValue({
      scanned: 3,
      recovered: 2,
      stillPending: 1,
    });

    await expect(service.refreshPendingStripeFees()).resolves.toEqual({
      scanned: 3,
      recovered: 2,
      stillPending: 1,
    });
  });
});
