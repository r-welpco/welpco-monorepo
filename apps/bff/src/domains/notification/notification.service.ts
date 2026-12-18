import { Injectable, Logger, Optional, Inject, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  getDisputeNotificationCopy,
  getJobLifecycleNotificationCopy,
  getPaymentNotificationCopy,
} from '@welpco/email';
import type {
  BookingEmailType,
  BookingEmailVariables,
  DisputeEmailType,
  DisputeEmailVariables,
  EmailLocale,
  JobLifecycleEmailType,
  JobLifecycleEmailVariables,
  PaymentEmailType,
  PaymentEmailVariables,
} from '@welpco/email';
import {
  Notification,
  NotificationPreference,
  NotificationChannel,
  NotificationCategory,
} from './entities';
import { UserAccount } from '../user-management/entities/user-account.entity';
import type { UserPreferredLocale } from '../../common/preferred-locale';
import {
  resolveUserLocale,
  buildBookingActionUrl,
  buildDisputeActionUrl,
  getFrontendBaseUrl,
} from './notification-locale.helper';

const DEDUP_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export const EMAIL_NOTIFICATION_SERVICE = 'EMAIL_NOTIFICATION_SERVICE';
export const SMS_NOTIFICATION_SERVICE = 'SMS_NOTIFICATION_SERVICE';
export const PUSH_NOTIFICATION_SERVICE = 'PUSH_NOTIFICATION_SERVICE';

/** Metadata keys forwarded to the app in the push payload (P-D6 link targets). */
const PUSH_DATA_KEYS = ['bookingId', 'disputeId', 'jobPostingId', 'jobId', 'messageId', 'threadId', 'kind'] as const;

export interface SendNotificationParams {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  emailSubject?: string;
  emailHtml?: string;
  /** When set, sends the booking email template (respects email preference). */
  bookingEmailType?: BookingEmailType;
  bookingEmailVariables?: BookingEmailVariables;
  paymentEmailType?: PaymentEmailType;
  paymentEmailVariables?: PaymentEmailVariables;
  disputeEmailType?: DisputeEmailType;
  disputeEmailVariables?: DisputeEmailVariables;
  jobLifecycleEmailType?: JobLifecycleEmailType;
  jobLifecycleEmailVariables?: JobLifecycleEmailVariables;
  /** Branded new-message email (S3). */
  newMessageEmail?: { messagesUrl: string; firstName?: string };
  /** Branded review-received email (S6) for welper reviewee. */
  reviewReceivedEmail?: { reviewUrl: string; firstName?: string };
  /** Branded payout-sent email (W9.1). */
  payoutSentEmail?: { accountUrl?: string; firstName?: string };
  /** Branded portfolio rejection email (extra). */
  portfolioRejectedEmail?: {
    profileUrl: string;
    rejectionReason?: string;
    firstName?: string;
  };
  /** Plain SMS body. When set (and smsEnabled), sends via Twilio/stub. */
  smsBody?: string;
  metadata?: Record<string, unknown>;
  /**
   * Restrict delivery to these channels (default: all, each subject to the
   * user's preferences). Reminders use in-app + push only.
   */
  channels?: NotificationChannel[];
  /** Push copy when it should differ from the in-app title/body (e.g. the sender's name for chat). */
  push?: { title?: string; body?: string };
}

export interface NotificationFilters {
  isRead?: boolean;
  page?: number;
  limit?: number;
}

export interface NotificationListResult {
  items: Notification[];
  total: number;
  page: number;
  limit: number;
}

export interface PreferenceUpdate {
  category: NotificationCategory;
  emailEnabled?: boolean;
  inAppEnabled?: boolean;
  smsEnabled?: boolean;
  pushEnabled?: boolean;
}

export interface EmitForUserParams {
  category: NotificationCategory;
  link?: string;
  metadata?: Record<string, unknown>;
  /** Legacy plain copy — prefer paymentEmailType / disputeEmailType. */
  title?: string;
  body?: string;
  /** Plain SMS body. When set (and smsEnabled), sends via Twilio/stub. */
  smsBody?: string;
  paymentEmailType?: PaymentEmailType;
  paymentEmailVariables?: PaymentEmailVariables;
  disputeEmailType?: DisputeEmailType;
  disputeEmailVariables?: DisputeEmailVariables;
  jobLifecycleEmailType?: JobLifecycleEmailType;
  jobLifecycleEmailVariables?: JobLifecycleEmailVariables;
}

export interface IEmailNotificationService {
  sendNotificationEmail(userId: string, subject: string, html: string): Promise<void>;
  sendGenericNotificationEmail?(
    userId: string,
    params: {
      title: string;
      body: string;
      actionUrl?: string;
      locale?: EmailLocale;
      category?: NotificationCategory;
    },
  ): Promise<void>;
  sendBookingEmailForUser?(
    userId: string,
    type: BookingEmailType,
    variables: BookingEmailVariables,
  ): Promise<void>;
  sendPaymentEmailForUser?(userId: string, type: PaymentEmailType, variables: PaymentEmailVariables): Promise<void>;
  sendDisputeEmailForUser?(userId: string, type: DisputeEmailType, variables: DisputeEmailVariables): Promise<void>;
  sendJobLifecycleEmailForUser?(
    userId: string,
    type: JobLifecycleEmailType,
    variables: JobLifecycleEmailVariables,
  ): Promise<void>;
  sendNewMessageEmailForUser?(userId: string, messagesUrl: string, firstName?: string): Promise<void>;
  sendReviewReceivedEmailForUser?(userId: string, reviewUrl: string, firstName?: string): Promise<void>;
  sendPayoutSentEmailForUser?(userId: string, accountUrl?: string, firstName?: string): Promise<void>;
  sendStripeConnectedEmailForUser?(userId: string, accountUrl: string, firstName?: string): Promise<void>;
  sendPortfolioRejectedEmailForUser?(
    userId: string,
    profileUrl: string,
    rejectionReason?: string,
    firstName?: string,
  ): Promise<void>;
  resolveLocaleForUser?(userId: string): Promise<EmailLocale>;
}

export interface ISmsNotificationService {
  sendNotificationSms(userId: string, body: string): Promise<void>;
}

export interface IPushNotificationService {
  sendToUser(
    userId: string,
    payload: { title: string; body: string; data: Record<string, string>; threadId?: string },
  ): Promise<void>;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(NotificationPreference)
    private readonly preferenceRepo: Repository<NotificationPreference>,
    @InjectRepository(UserAccount)
    private readonly userRepo: Repository<UserAccount>,
    @Optional()
    @Inject(EMAIL_NOTIFICATION_SERVICE)
    private readonly emailNotificationService?: IEmailNotificationService,
    @Optional()
    @Inject(SMS_NOTIFICATION_SERVICE)
    private readonly smsNotificationService?: ISmsNotificationService,
    @Optional()
    @Inject(PUSH_NOTIFICATION_SERVICE)
    private readonly pushNotificationService?: IPushNotificationService,
  ) {}

  async resolveLocaleForUser(userId: string): Promise<UserPreferredLocale> {
    return resolveUserLocale(this.userRepo, userId);
  }

  async emitForUser(userId: string, params: EmitForUserParams): Promise<Notification | null> {
    const {
      category,
      metadata,
      paymentEmailType,
      paymentEmailVariables,
      disputeEmailType,
      disputeEmailVariables,
      jobLifecycleEmailType,
      jobLifecycleEmailVariables,
      smsBody,
    } = params;

    const locale = await resolveUserLocale(this.userRepo, userId);
    let title = params.title ?? '';
    let body = params.body ?? '';

    const paymentVars = paymentEmailVariables ? { ...paymentEmailVariables } : undefined;
    const disputeVars = disputeEmailVariables ? { ...disputeEmailVariables } : undefined;
    const jobVars = jobLifecycleEmailVariables ? { ...jobLifecycleEmailVariables } : undefined;

    const bookingId = metadata?.bookingId as string | undefined;
    const disputeId = metadata?.disputeId as string | undefined;
    let actionLink = params.link;
    if (!actionLink && bookingId) {
      actionLink = buildBookingActionUrl(getFrontendBaseUrl(), bookingId, locale);
    } else if (!actionLink && disputeId) {
      actionLink = buildDisputeActionUrl(getFrontendBaseUrl(), disputeId, locale);
    }

    if (paymentEmailType && paymentVars) {
      const copy = getPaymentNotificationCopy(paymentEmailType, locale, paymentVars);
      title = copy.title;
      body = copy.body;
      if (actionLink) paymentVars.bookingUrl = actionLink;
    } else if (disputeEmailType && disputeVars) {
      const copy = getDisputeNotificationCopy(disputeEmailType, locale, disputeVars);
      title = copy.title;
      body = copy.body;
      if (actionLink) disputeVars.disputeUrl = actionLink;
    } else if (jobLifecycleEmailType && jobVars) {
      const copy = getJobLifecycleNotificationCopy(jobLifecycleEmailType, locale, jobVars);
      title = copy.title;
      body = copy.body;
      if (actionLink) jobVars.actionUrl = actionLink;
    }

    const mergedMeta: Record<string, unknown> = {
      ...(metadata ?? {}),
    };
    if (actionLink && mergedMeta.actionUrl == null) {
      mergedMeta.actionUrl = actionLink;
    }

    try {
      return await this.send({
        userId,
        category,
        title,
        body,
        paymentEmailType,
        paymentEmailVariables: paymentVars,
        disputeEmailType,
        disputeEmailVariables: disputeVars,
        jobLifecycleEmailType,
        jobLifecycleEmailVariables: jobVars,
        smsBody,
        metadata: mergedMeta,
      });
    } catch (err) {
      this.logger.warn(
        `Failed to emit notification for user ${userId} (${category}): ${(err as Error).message}`,
      );
      return null;
    }
  }

  /** Only in-app delivery can participate in a database transaction. */
  async send(params: SendNotificationParams, manager?: EntityManager): Promise<Notification | null> {
    if (manager && (params.channels?.length !== 1 || params.channels[0] !== NotificationChannel.IN_APP)) {
      throw new Error('Transactional delivery requires the in-app channel only');
    }
    const preferences = manager?.getRepository(NotificationPreference) ?? this.preferenceRepo;
    const notifications = manager?.getRepository(Notification) ?? this.notificationRepo;
    const {
      userId,
      category,
      title,
      body,
      emailSubject,
      emailHtml,
      bookingEmailType,
      bookingEmailVariables,
      paymentEmailType,
      paymentEmailVariables,
      disputeEmailType,
      disputeEmailVariables,
      jobLifecycleEmailType,
      jobLifecycleEmailVariables,
      newMessageEmail,
      reviewReceivedEmail,
      payoutSentEmail,
      portfolioRejectedEmail,
      smsBody,
      metadata,
    } = params;
    const allowed = (channel: NotificationChannel) => !params.channels || params.channels.includes(channel);

    const bookingId = metadata?.bookingId as string | undefined;
    const kind = metadata?.kind as string | undefined;
    const conversationId = category === NotificationCategory.MESSAGE ? metadata?.conversationId as string | undefined : undefined;
    const duplicate = Boolean(bookingId && (await this.isDuplicate(userId, category, bookingId, kind, conversationId)));
    if (duplicate && category !== NotificationCategory.MESSAGE) {
      this.logger.debug(
        `Skipping duplicate notification userId=${userId} category=${category} bookingId=${bookingId} kind=${kind ?? ''}`,
      );
      return null;
    }

    const prefs = await preferences.findOne({ where: { userId, category } });
    const pushEnabled = (prefs?.pushEnabled ?? true) && allowed(NotificationChannel.PUSH);

    if (duplicate) {
      // A burst of chat messages: one in-app row and one email per 5 minutes,
      // but every message still reaches the phone (P-D3).
      if (pushEnabled) this.dispatchPush(params, null);
      return null;
    }

    const inAppEnabled = (prefs?.inAppEnabled ?? true) && allowed(NotificationChannel.IN_APP);

    let notification: Notification | null = null;
    if (inAppEnabled) {
      notification = notifications.create({
        userId,
        channel: NotificationChannel.IN_APP,
        category,
        title,
        body,
        metadata: metadata ?? null,
      });
      notification = await notifications.save(notification);
    }

    const emailEnabled = (prefs?.emailEnabled ?? true) && allowed(NotificationChannel.EMAIL);
    if (emailEnabled && this.emailNotificationService) {
      try {
        if (bookingEmailType && bookingEmailVariables && this.emailNotificationService.sendBookingEmailForUser) {
          await this.emailNotificationService.sendBookingEmailForUser(userId, bookingEmailType, bookingEmailVariables);
        } else if (paymentEmailType && paymentEmailVariables && this.emailNotificationService.sendPaymentEmailForUser) {
          await this.emailNotificationService.sendPaymentEmailForUser(userId, paymentEmailType, paymentEmailVariables);
        } else if (disputeEmailType && disputeEmailVariables && this.emailNotificationService.sendDisputeEmailForUser) {
          await this.emailNotificationService.sendDisputeEmailForUser(userId, disputeEmailType, disputeEmailVariables);
        } else if (
          jobLifecycleEmailType &&
          jobLifecycleEmailVariables &&
          this.emailNotificationService.sendJobLifecycleEmailForUser
        ) {
          await this.emailNotificationService.sendJobLifecycleEmailForUser(
            userId,
            jobLifecycleEmailType,
            jobLifecycleEmailVariables,
          );
        } else if (newMessageEmail && this.emailNotificationService.sendNewMessageEmailForUser) {
          await this.emailNotificationService.sendNewMessageEmailForUser(
            userId,
            newMessageEmail.messagesUrl,
            newMessageEmail.firstName,
          );
        } else if (reviewReceivedEmail && this.emailNotificationService.sendReviewReceivedEmailForUser) {
          await this.emailNotificationService.sendReviewReceivedEmailForUser(
            userId,
            reviewReceivedEmail.reviewUrl,
            reviewReceivedEmail.firstName,
          );
        } else if (payoutSentEmail && this.emailNotificationService.sendPayoutSentEmailForUser) {
          await this.emailNotificationService.sendPayoutSentEmailForUser(
            userId,
            payoutSentEmail.accountUrl,
            payoutSentEmail.firstName,
          );
        } else if (
          portfolioRejectedEmail &&
          this.emailNotificationService.sendPortfolioRejectedEmailForUser
        ) {
          await this.emailNotificationService.sendPortfolioRejectedEmailForUser(
            userId,
            portfolioRejectedEmail.profileUrl,
            portfolioRejectedEmail.rejectionReason,
            portfolioRejectedEmail.firstName,
          );
        } else if (
          title &&
          body &&
          this.emailNotificationService.sendGenericNotificationEmail
        ) {
          const locale = await resolveUserLocale(this.userRepo, userId);
          const actionUrl = metadata?.actionUrl as string | undefined;
          await this.emailNotificationService.sendGenericNotificationEmail(userId, {
            title,
            body,
            actionUrl,
            locale: locale as EmailLocale,
            category,
          });
        } else if (emailSubject && emailHtml) {
          await this.emailNotificationService.sendNotificationEmail(userId, emailSubject, emailHtml);
        }
      } catch (err) {
        this.logger.warn(`Failed to send notification email to user ${userId}: ${(err as Error).message}`);
      }
    }

    const smsEnabled = (prefs?.smsEnabled ?? true) && allowed(NotificationChannel.SMS);
    const resolvedSmsBody = smsBody?.trim();
    if (smsEnabled && resolvedSmsBody && this.smsNotificationService) {
      try {
        await this.smsNotificationService.sendNotificationSms(userId, resolvedSmsBody);
      } catch (err) {
        this.logger.warn(
          `Failed to send notification SMS to user ${userId}: ${(err as Error).message}`,
        );
      }
    }

    if (pushEnabled) this.dispatchPush(params, notification);

    return notification;
  }

  /**
   * Fire-and-forget: the push service talks to Expo over HTTPS, and a slow or
   * failed push must never delay or fail the action that triggered it.
   */
  private dispatchPush(params: SendNotificationParams, notification: Notification | null): void {
    if (!this.pushNotificationService) return;
    const title = (params.push?.title ?? params.title).trim();
    const body = (params.push?.body ?? params.body).trim();
    if (!title && !body) return;

    const metadata = params.metadata ?? {};
    const data: Record<string, string> = { category: params.category };
    if (notification?.id) data.notificationId = notification.id;
    for (const key of PUSH_DATA_KEYS) {
      const value = metadata[key];
      if (typeof value === 'string' && value) data[key] = value;
    }
    if (typeof metadata.actionUrl === 'string' && metadata.actionUrl) data.url = metadata.actionUrl;

    const threadId = typeof metadata.conversationId === 'string' ? metadata.conversationId : data.bookingId;
    void this.pushNotificationService
      .sendToUser(params.userId, { title, body, data, threadId })
      .catch((err: Error) => {
        this.logger.warn(`Failed to send push to user ${params.userId}: ${err.message}`);
      });
  }

  private async isDuplicate(
    userId: string,
    category: string,
    bookingId: string,
    kind?: string,
    conversationId?: string,
  ): Promise<boolean> {
    const since = new Date(Date.now() - DEDUP_WINDOW_MS);
    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.user_id = :userId', { userId })
      .andWhere('n.category = :category', { category })
      .andWhere('n.created_at > :since', { since })
      .andWhere(conversationId ? "n.metadata->>'conversationId' = :conversationId" : "n.metadata->>'bookingId' = :bookingId",
        conversationId ? { conversationId } : { bookingId });

    if (kind) {
      qb.andWhere("COALESCE(n.metadata->>'kind', '') = :kind", { kind });
    } else {
      qb.andWhere("(n.metadata->>'kind' IS NULL OR n.metadata->>'kind' = '')");
    }

    const count = await qb.getCount();
    return count > 0;
  }

  async findAll(userId: string, filters: NotificationFilters = {}): Promise<NotificationListResult> {
    const page = Math.max(1, filters.page ?? DEFAULT_PAGE);
    const limit = Math.min(MAX_LIMIT, Math.max(1, filters.limit ?? DEFAULT_LIMIT));
    const skip = (page - 1) * limit;

    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.user_id = :userId', { userId })
      .orderBy('n.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (filters.isRead !== undefined) {
      qb.andWhere('n.is_read = :isRead', { isRead: filters.isRead });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.notificationRepo.count({
      where: { userId, isRead: false },
    });
  }

  async markAsRead(userId: string, notificationId: string): Promise<Notification> {
    const notification = await this.notificationRepo.findOne({
      where: { id: notificationId, userId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    notification.isRead = true;
    notification.readAt = new Date();
    return this.notificationRepo.save(notification);
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationRepo.update(
      { userId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
  }

  /** Removes all in-app notifications for the user; preferences are unchanged. */
  async clearAllNotifications(userId: string): Promise<void> {
    await this.notificationRepo.delete({ userId });
  }

  async getPreferences(userId: string): Promise<NotificationPreference[]> {
    const categories = Object.values(NotificationCategory);
    const existing = await this.preferenceRepo.find({ where: { userId } });
    const existingCats = new Set(existing.map((row) => row.category));
    const missing = categories.filter((category) => !existingCats.has(category));

    if (missing.length > 0) {
      await this.preferenceRepo.insert(
        missing.map((category) => ({
          userId,
          category,
          emailEnabled: true,
          inAppEnabled: true,
          smsEnabled: true,
          pushEnabled: true,
        })),
      );
    }

    return this.preferenceRepo.find({
      where: { userId },
      order: { category: 'ASC' },
    });
  }

  async updatePreferences(userId: string, updates: PreferenceUpdate[]): Promise<NotificationPreference[]> {
    for (const u of updates) {
      const existing = await this.preferenceRepo.findOne({ where: { userId, category: u.category } });
      const emailEnabled = u.emailEnabled !== undefined ? u.emailEnabled : (existing?.emailEnabled ?? true);
      const inAppEnabled = u.inAppEnabled !== undefined ? u.inAppEnabled : (existing?.inAppEnabled ?? true);
      const smsEnabled = u.smsEnabled !== undefined ? u.smsEnabled : (existing?.smsEnabled ?? true);
      const pushEnabled = u.pushEnabled !== undefined ? u.pushEnabled : (existing?.pushEnabled ?? true);
      await this.preferenceRepo.upsert(
        {
          userId,
          category: u.category,
          emailEnabled,
          inAppEnabled,
          smsEnabled,
          pushEnabled,
        },
        { conflictPaths: ['userId', 'category'] },
      );
    }
    return this.getPreferences(userId);
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.notificationRepo.delete({ userId });
    await this.preferenceRepo.delete({ userId });
  }
}
