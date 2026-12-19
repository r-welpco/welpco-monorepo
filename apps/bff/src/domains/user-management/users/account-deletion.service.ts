import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, LessThanOrEqual } from 'typeorm';
import { S3UrlPresignerService } from '../../../clients/s3';
import { BookingRequest, BookingRequestStatus } from '../../booking/entities/booking-request.entity';
import { BookingSeries } from '../../booking/entities/booking-series.entity';
import { Dispute } from '../../dispute/entities/dispute.entity';
import type { DisputeStatus } from '../../dispute/entities/dispute-status.enum';
import { JobApplication } from '../../job-posting/entities/job-application.entity';
import { JobPosting } from '../../job-posting/entities/job-posting.entity';
import { JobApplicationStatus, JobPostingStatus } from '../../job-posting/entities/job-posting-status.enum';
import { Notification } from '../../notification/entities/notification.entity';
import { NotificationPreference } from '../../notification/entities/notification-preference.entity';
import { PushDevice } from '../../notification/entities/push-device.entity';
import { WelperPayoutLedgerStatus } from '../../payment/entities/payout-ledger-status.enum';
import { WelperPayoutLedger } from '../../payment/entities/welper-payout-ledger.entity';
import { createStripeClient } from '../../payment/stripe-client';
import { AvailabilityCalendar } from '../../profile-management/entities/availability-calendar.entity';
import { AvailabilityException } from '../../profile-management/entities/availability-exception.entity';
import { CustomerProfile } from '../../profile-management/entities/customer-profile.entity';
import { FavoriteWelper } from '../../profile-management/entities/favorite-welper.entity';
import { ProfileVisibility } from '../../profile-management/entities/profile-visibility.enum';
import { ServiceOffering } from '../../profile-management/entities/service-offering.entity';
import { WelperPortfolioPhoto } from '../../profile-management/entities/welper-portfolio-photo.entity';
import { WelperProfile } from '../../profile-management/entities/welper-profile.entity';
import { BackgroundCheckOrder } from '../../safety-verification/entities/background-check-order.entity';
import { MinorGuardianConsent } from '../../safety-verification/entities/minor-guardian-consent.entity';
import { StatusChangeReasonCode } from '../admin/dto/status-change-reason-code.enum';
import { EmailVerificationToken } from '../entities/email-verification-token.entity';
import { UserBlock } from '../entities/user-block.entity';
import { AccountStatus, UserAccount } from '../entities/user-account.entity';
import { EventPublisherService } from '../events/event-publisher.service';

/** What stops an account from being deleted right now. */
export type DeletionBlocker =
  | 'active_bookings'
  | 'payment_in_progress'
  | 'pending_payout'
  | 'open_dispute';

/** Days between the request and the erasure. Support can restore the account in between. */
export const DELETION_GRACE_DAYS = 30;

/** Status reason left on an account once its personal data is gone. */
export const DATA_ERASED_REASON_CODE = 'data_erased';

export const ACCOUNT_DELETION_BLOCKED = 'ACCOUNT_DELETION_BLOCKED';

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_BOOKING_STATUSES = [
  BookingRequestStatus.PENDING,
  BookingRequestStatus.ACCEPTED,
  BookingRequestStatus.IN_PROGRESS,
];
const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  'open',
  'in_review',
  'escalated',
  'awaiting_refund',
  'awaiting_recovery',
];
const UNPAID_LEDGER_STATUSES = [
  WelperPayoutLedgerStatus.PENDING,
  WelperPayoutLedgerStatus.SCHEDULED,
  WelperPayoutLedgerStatus.FAILED,
];

export function erasedEmailFor(userId: string): string {
  return `deleted-${userId}@deleted.welpco.invalid`;
}

/**
 * Account deletion in two steps. The request deactivates the account at once
 * and is refused while the person still has open business. After
 * `DELETION_GRACE_DAYS` the personal data is erased and the email is freed.
 * Bookings, payments, receipts, payouts, disputes, reviews and messages stay
 * on the now-anonymous account: this is the one place that decides what is
 * kept and what is erased.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly storage: S3UrlPresignerService,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async blockers(userId: string): Promise<DeletionBlocker[]> {
    const manager = this.dataSource.manager;
    const bookingsIn = (statuses: BookingRequestStatus[]) =>
      manager.count(BookingRequest, {
        where: [
          { customerId: userId, status: In(statuses) },
          { welperId: userId, status: In(statuses) },
        ],
      });

    const [openBookings, openSeries, awaitingPayment, disputedBookings, openDisputes, unpaidEarnings] =
      await Promise.all([
        bookingsIn(OPEN_BOOKING_STATUSES),
        manager.count(BookingSeries, {
          where: [
            { customerId: userId, status: In(['pending', 'active']) },
            { welperId: userId, status: In(['pending', 'active']) },
          ],
        }),
        bookingsIn([BookingRequestStatus.COMPLETED]),
        bookingsIn([BookingRequestStatus.DISPUTED]),
        manager
          .createQueryBuilder(Dispute, 'd')
          .innerJoin(BookingRequest, 'b', 'b.id = d.booking_id')
          .where('d.status IN (:...open)', { open: OPEN_DISPUTE_STATUSES })
          .andWhere('(b.customer_id = :userId OR b.welper_id = :userId)', { userId })
          .getCount(),
        manager.count(WelperPayoutLedger, {
          where: { welperId: userId, status: In(UNPAID_LEDGER_STATUSES) },
        }),
      ]);

    const found: DeletionBlocker[] = [];
    if (openBookings + openSeries > 0) found.push('active_bookings');
    if (awaitingPayment > 0) found.push('payment_in_progress');
    if (unpaidEarnings > 0) found.push('pending_payout');
    if (disputedBookings + openDisputes > 0) found.push('open_dispute');
    return found;
  }

  /** Step one: deactivate now. Returns the date the personal data is erased. */
  async requestDeletion(userId: string, now: Date = new Date()): Promise<Date> {
    const existing = await this.dataSource.manager.findOne(UserAccount, { where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');

    const blockers = await this.blockers(userId);
    if (blockers.length > 0) {
      throw new ConflictException({
        message: 'This account still has open bookings, payments or disputes',
        code: ACCOUNT_DELETION_BLOCKED,
        blockers,
      });
    }

    const eraseAfter = new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS);
    const oldStatus = existing.status;

    await this.dataSource.transaction(async (manager) => {
      await manager.update(UserAccount, { id: userId }, {
        status: AccountStatus.DEACTIVATED,
        authVersion: (existing.authVersion ?? 0) + 1,
        statusChangedAt: now,
        statusChangedByAdminId: null,
        statusChangeReasonCode: StatusChangeReasonCode.USER_REQUESTED,
        statusChangeReasonDetail: `Deleted by the user. Personal data is erased after ${eraseAfter.toISOString().slice(0, 10)}.`,
      });
      await manager.delete(PushDevice, { userId });
      await manager.query('DELETE FROM calendar_subscriptions WHERE user_id = $1', [userId]);
      await manager.update(
        JobPosting,
        { customerId: userId, status: In([JobPostingStatus.PUBLISHED, JobPostingStatus.APPLICATIONS_OPEN]) },
        { status: JobPostingStatus.CANCELLED },
      );
      await manager.update(
        JobApplication,
        { welperId: userId, status: JobApplicationStatus.PENDING },
        { status: JobApplicationStatus.WITHDRAWN },
      );
    });

    await this.eventPublisher.publishAccountStatusChanged({
      userId,
      oldStatus,
      newStatus: AccountStatus.DEACTIVATED,
      timestamp: now.toISOString(),
    });
    return eraseAfter;
  }

  /** Step two, run by the scheduler: erase every account whose wait is over. */
  async eraseDue(now: Date = new Date()): Promise<{ erased: number; failed: number }> {
    const due = await this.dataSource.manager.find(UserAccount, {
      select: { id: true },
      where: {
        status: AccountStatus.DEACTIVATED,
        statusChangeReasonCode: StatusChangeReasonCode.USER_REQUESTED,
        // An admin closing an account on request is not a self-service deletion.
        statusChangedByAdminId: IsNull(),
        statusChangedAt: LessThanOrEqual(new Date(now.getTime() - DELETION_GRACE_DAYS * DAY_MS)),
      },
      order: { statusChangedAt: 'ASC' },
      take: 50,
    });

    let erased = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        await this.erase(id, now);
        erased += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(`Could not erase account ${id}: ${String(error)}`);
      }
    }
    return { erased, failed };
  }

  /**
   * Erases one account. Outside services go first: if Stripe or storage
   * fails, nothing is marked erased and the next run tries again.
   */
  async erase(userId: string, now: Date = new Date()): Promise<void> {
    const user = await this.dataSource.manager.findOne(UserAccount, { where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    await this.detachSavedCards(user);
    await this.storage.deletePrefix(`profiles/${userId}/`);
    await this.storage.deletePrefix(`portfolio/${userId}/`);

    await this.dataSource.transaction((manager) => this.eraseRows(manager, user, now));
    this.logger.log(`Erased personal data of account ${userId}`);
  }

  private async detachSavedCards(user: UserAccount): Promise<void> {
    if (!user.stripeCustomerId) return;
    const secretKey = this.config.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey) return;
    const stripe = createStripeClient(secretKey);
    const cards = await stripe.paymentMethods.list({ customer: user.stripeCustomerId, limit: 100 });
    for (const card of cards.data) {
      await stripe.paymentMethods.detach(card.id);
    }
  }

  private async eraseRows(manager: EntityManager, user: UserAccount, now: Date): Promise<void> {
    const userId = user.id;
    const name = { firstName: 'Deleted', lastName: 'user' };

    await manager.update(UserAccount, { id: userId }, {
      email: erasedEmailFor(userId),
      pendingEmail: null,
      emailVerified: false,
      // Not a bcrypt hash, so no password can ever match it.
      passwordHash: 'erased',
      authVersion: (user.authVersion ?? 0) + 1,
      lastLoginAt: null,
      stripeDefaultPaymentMethodId: null,
      statusChangeReasonCode: DATA_ERASED_REASON_CODE,
      statusChangeReasonDetail: `Deleted by the user. Personal data erased on ${now.toISOString().slice(0, 10)}.`,
    });

    await manager.update(CustomerProfile, { customerId: userId }, {
      ...name,
      phoneNumber: null,
      dateOfBirth: null,
      address: null,
      profilePhotoUrl: null,
      servicePreferences: null,
    });
    // The link is erased with the profile, but stays reserved: see RetiredHandles.
    await manager.query(
      `INSERT INTO retired_welper_handles (handle_hash)
       SELECT encode(sha256(convert_to(handle, 'UTF8')), 'hex') FROM welper_profiles
       WHERE welper_id = $1 AND handle IS NOT NULL
       ON CONFLICT DO NOTHING`,
      [userId],
    );
    await manager.update(WelperProfile, { welperId: userId }, {
      ...name,
      phoneNumber: null,
      dateOfBirth: null,
      bio: null,
      handle: null,
      profilePhotoUrl: null,
      serviceArea: null,
      latitude: null,
      longitude: null,
      serviceAreaCity: null,
      serviceAreaPostalCodes: null,
      profileVisibility: ProfileVisibility.PRIVATE,
    });

    await manager.delete(WelperPortfolioPhoto, { welperId: userId });
    await manager.update(ServiceOffering, { welperId: userId }, {
      active: false,
      serviceDescription: '',
      serviceArea: null,
    });
    await manager.delete(AvailabilityException, { welperId: userId });
    await manager.delete(AvailabilityCalendar, { welperId: userId });

    await manager.delete(FavoriteWelper, { customerId: userId });
    await manager.delete(FavoriteWelper, { welperId: userId });
    await manager.delete(UserBlock, { blockerId: userId });
    await manager.delete(UserBlock, { blockedId: userId });
    await manager.delete(Notification, { userId });
    await manager.delete(NotificationPreference, { userId });
    await manager.delete(PushDevice, { userId });
    await manager.delete(EmailVerificationToken, { userId });

    // Job posts that never became a booking keep no address; proposals keep no text.
    await manager.update(
      JobPosting,
      { customerId: userId, bookingId: IsNull() },
      { locationAddress: '', locationLat: null, locationLng: null },
    );
    await manager.update(JobApplication, { welperId: userId }, { proposalMessage: '' });

    await manager.update(MinorGuardianConsent, { minorUserId: userId }, {
      guardianFullName: 'Deleted',
      guardianEmail: erasedEmailFor(userId),
      guardianPhone: '',
      ipAddress: null,
      userAgent: null,
      tokenHash: null,
      managementTokenHash: null,
    });
    await manager.update(BackgroundCheckOrder, { userId }, { certnApplicantUrl: null });
  }
}
