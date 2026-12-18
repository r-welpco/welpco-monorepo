import { ConflictException, NotFoundException } from '@nestjs/common';
import { BookingRequest, BookingRequestStatus } from '../../booking/entities/booking-request.entity';
import { BookingSeries } from '../../booking/entities/booking-series.entity';
import { JobPosting } from '../../job-posting/entities/job-posting.entity';
import { PushDevice } from '../../notification/entities/push-device.entity';
import { WelperPayoutLedger } from '../../payment/entities/welper-payout-ledger.entity';
import { CustomerProfile } from '../../profile-management/entities/customer-profile.entity';
import { WelperPortfolioPhoto } from '../../profile-management/entities/welper-portfolio-photo.entity';
import { WelperProfile } from '../../profile-management/entities/welper-profile.entity';
import { StatusChangeReasonCode } from '../admin/dto/status-change-reason-code.enum';
import { AccountStatus, UserAccount } from '../entities/user-account.entity';
import {
  AccountDeletionService,
  DATA_ERASED_REASON_CODE,
  DELETION_GRACE_DAYS,
  erasedEmailFor,
} from './account-deletion.service';

const mockStripe = {
  paymentMethods: { list: jest.fn(), detach: jest.fn() },
};
jest.mock('../../payment/stripe-client', () => ({
  createStripeClient: () => mockStripe,
}));

const USER_ID = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const NOW = new Date('2026-12-13T10:00:00Z');

describe('AccountDeletionService', () => {
  /** Rows the fake database reports, by what the service counts. */
  let counts: {
    openBookings: number;
    completedBookings: number;
    disputedBookings: number;
    series: number;
    disputes: number;
    ledger: number;
  };
  let user: Partial<UserAccount> | null;
  let dueAccounts: Array<{ id: string }>;
  let manager: {
    count: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    update: jest.Mock;
    query: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let storage: { deletePrefix: jest.Mock };
  let eventPublisher: { publishAccountStatusChanged: jest.Mock };
  let config: { get: jest.Mock };
  let service: AccountDeletionService;

  const updatesOf = (entity: unknown) =>
    manager.update.mock.calls.filter(([target]) => target === entity).map(([, , values]) => values);
  const deletedEntities = () => manager.delete.mock.calls.map(([target]) => target);

  beforeEach(() => {
    jest.clearAllMocks();
    counts = { openBookings: 0, completedBookings: 0, disputedBookings: 0, series: 0, disputes: 0, ledger: 0 };
    user = {
      id: USER_ID,
      email: 'person@example.com',
      status: AccountStatus.ACTIVE,
      authVersion: 3,
      stripeCustomerId: 'cus_1',
    };
    dueAccounts = [];

    manager = {
      count: jest.fn(async (entity: unknown, options: { where: Array<{ status: { value: string[] } }> }) => {
        if (entity === BookingSeries) return counts.series;
        if (entity === WelperPayoutLedger) return counts.ledger;
        if (entity === BookingRequest) {
          const statuses = options.where[0].status.value;
          if (statuses.includes(BookingRequestStatus.COMPLETED)) return counts.completedBookings;
          if (statuses.includes(BookingRequestStatus.DISPUTED)) return counts.disputedBookings;
          return counts.openBookings;
        }
        return 0;
      }),
      findOne: jest.fn(async () => user),
      find: jest.fn(async (entity: unknown) => (entity === UserAccount ? dueAccounts : [])),
      update: jest.fn(async () => undefined),
      query: jest.fn(),
      delete: jest.fn(async () => undefined),
      createQueryBuilder: jest.fn(() => {
        const builder = {
          innerJoin: () => builder,
          where: () => builder,
          andWhere: () => builder,
          getCount: async () => counts.disputes,
        };
        return builder;
      }),
    };
    const dataSource = {
      manager,
      transaction: jest.fn(async (work: (m: typeof manager) => Promise<void>) => work(manager)),
    };
    storage = { deletePrefix: jest.fn(async () => 0) };
    eventPublisher = { publishAccountStatusChanged: jest.fn(async () => undefined) };
    config = { get: jest.fn(() => 'sk_test_x') };
    mockStripe.paymentMethods.list.mockResolvedValue({ data: [{ id: 'pm_1' }, { id: 'pm_2' }] });
    mockStripe.paymentMethods.detach.mockResolvedValue({});

    service = new AccountDeletionService(
      dataSource as never,
      config as never,
      storage as never,
      eventPublisher as never,
    );
  });

  describe('blockers', () => {
    it('finds nothing in the way of a quiet account', async () => {
      await expect(service.blockers(USER_ID)).resolves.toEqual([]);
    });

    it.each([
      ['an open booking', { openBookings: 1 }, 'active_bookings'],
      ['a recurring booking', { series: 1 }, 'active_bookings'],
      ['a completed job awaiting payment', { completedBookings: 1 }, 'payment_in_progress'],
      ['earnings not yet transferred', { ledger: 2 }, 'pending_payout'],
      ['a disputed booking', { disputedBookings: 1 }, 'open_dispute'],
      ['an open dispute', { disputes: 1 }, 'open_dispute'],
    ])('reports %s', async (_label, change, blocker) => {
      Object.assign(counts, change);
      await expect(service.blockers(USER_ID)).resolves.toEqual([blocker]);
    });
  });

  describe('requestDeletion', () => {
    it('refuses with the list of blockers and changes nothing', async () => {
      counts.openBookings = 1;
      counts.ledger = 1;

      const error = await service.requestDeletion(USER_ID, NOW).catch((caught) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        code: 'ACCOUNT_DELETION_BLOCKED',
        blockers: ['active_bookings', 'pending_payout'],
      });
      expect(manager.update).not.toHaveBeenCalled();
      expect(eventPublisher.publishAccountStatusChanged).not.toHaveBeenCalled();
    });

    it('deactivates, signs out everywhere and marks the account as deleted by the user', async () => {
      const eraseAfter = await service.requestDeletion(USER_ID, NOW);

      expect(eraseAfter.toISOString()).toBe('2027-01-12T10:00:00.000Z');
      expect(updatesOf(UserAccount)[0]).toMatchObject({
        status: AccountStatus.DEACTIVATED,
        authVersion: 4,
        statusChangedAt: NOW,
        statusChangedByAdminId: null,
        statusChangeReasonCode: StatusChangeReasonCode.USER_REQUESTED,
      });
      expect(deletedEntities()).toEqual([PushDevice]);
      expect(manager.query).toHaveBeenCalledWith('DELETE FROM calendar_subscriptions WHERE user_id = $1', [USER_ID]);
      expect(updatesOf(JobPosting)).toEqual([{ status: 'cancelled' }]);
      expect(eventPublisher.publishAccountStatusChanged).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID, newStatus: AccountStatus.DEACTIVATED }),
      );
    });

    it('fails for an unknown account', async () => {
      user = null;
      await expect(service.requestDeletion(USER_ID, NOW)).rejects.toThrow(NotFoundException);
    });
  });

  describe('eraseDue', () => {
    it('looks only for self-deleted accounts older than the wait', async () => {
      await service.eraseDue(NOW);

      const { where } = manager.find.mock.calls[0][1];
      expect(where.status).toBe(AccountStatus.DEACTIVATED);
      expect(where.statusChangeReasonCode).toBe(StatusChangeReasonCode.USER_REQUESTED);
      expect(where.statusChangedByAdminId.type).toBe('isNull');
      expect(where.statusChangedAt.value).toEqual(
        new Date(NOW.getTime() - DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000),
      );
    });

    it('keeps going when one account fails', async () => {
      dueAccounts = [{ id: 'a' }, { id: 'b' }];
      storage.deletePrefix.mockRejectedValueOnce(new Error('storage down'));

      await expect(service.eraseDue(NOW)).resolves.toEqual({ erased: 1, failed: 1 });
    });
  });

  describe('erase', () => {
    it('frees the email, removes the password and clears both profiles', async () => {
      await service.erase(USER_ID, NOW);

      expect(updatesOf(UserAccount)[0]).toMatchObject({
        email: erasedEmailFor(USER_ID),
        pendingEmail: null,
        passwordHash: 'erased',
        stripeDefaultPaymentMethodId: null,
        statusChangeReasonCode: DATA_ERASED_REASON_CODE,
      });
      expect(updatesOf(CustomerProfile)[0]).toMatchObject({
        firstName: 'Deleted',
        lastName: 'user',
        phoneNumber: null,
        address: null,
        dateOfBirth: null,
        profilePhotoUrl: null,
      });
      expect(updatesOf(WelperProfile)[0]).toMatchObject({
        phoneNumber: null,
        bio: null,
        handle: null,
        latitude: null,
        longitude: null,
        profileVisibility: 'Private',
      });
      expect(deletedEntities()).toContain(WelperPortfolioPhoto);
    });

    it('detaches saved cards and deletes stored photos', async () => {
      await service.erase(USER_ID, NOW);

      expect(mockStripe.paymentMethods.detach.mock.calls).toEqual([['pm_1'], ['pm_2']]);
      expect(storage.deletePrefix.mock.calls).toEqual([
        [`profiles/${USER_ID}/`],
        [`portfolio/${USER_ID}/`],
      ]);
    });

    it('never touches bookings, payments or the payout ledger', async () => {
      await service.erase(USER_ID, NOW);

      const touched = [...manager.update.mock.calls, ...manager.delete.mock.calls].map(([target]) => target);
      expect(touched).not.toContain(BookingRequest);
      expect(touched).not.toContain(WelperPayoutLedger);
      expect(touched.map((target) => (target as { name: string }).name)).not.toEqual(
        expect.arrayContaining(['BookingPayment', 'BookingRefund', 'BookingServiceReceipt', 'Dispute', 'Review', 'Message']),
      );
    });

    it('erases nothing when Stripe fails, so the next run retries', async () => {
      mockStripe.paymentMethods.list.mockRejectedValue(new Error('stripe down'));

      await expect(service.erase(USER_ID, NOW)).rejects.toThrow('stripe down');
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('skips Stripe when the account never had a customer', async () => {
      user = { ...user, stripeCustomerId: null };
      await service.erase(USER_ID, NOW);
      expect(mockStripe.paymentMethods.list).not.toHaveBeenCalled();
    });
  });
});
