import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { scheduledTimeToUtcMs } from './booking-schedule-time';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory, NotificationChannel } from '../notification/entities';
import { buildBookingActionUrl, getFrontendBaseUrl } from '../notification/notification-locale.helper';
import { WelperProfileService } from '../profile-management/welper-profile/welper-profile.service';
import { CustomerProfileService } from '../profile-management/customer-profile/customer-profile.service';

/** Reminders go out for jobs starting within this window (docs/mobile-phase-4-plan.md, P-D4). */
export const REMINDER_LEAD_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Locale = 'en' | 'fr';

function startTimeLabel(startMs: number, timeZone: string | null, locale: Locale): string {
  const options: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  try {
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(startMs));
  } catch {
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', options).format(new Date(startMs));
  }
}

export function welperReminderCopy(locale: Locale, time: string, customerName: string | null) {
  if (locale === 'fr') {
    return {
      title: `Votre service commence à ${time}`,
      body: customerName
        ? `Avec ${customerName}. Signalez votre arrivée dans l'application une fois sur place.`
        : "Signalez votre arrivée dans l'application une fois sur place.",
    };
  }
  return {
    title: `Your job starts at ${time}`,
    body: customerName
      ? `With ${customerName}. Check in from the app when you arrive.`
      : 'Check in from the app when you arrive.',
  };
}

export function customerReminderCopy(locale: Locale, time: string, welperName: string | null) {
  if (locale === 'fr') {
    return {
      title: welperName ? `${welperName} arrive à ${time}` : `Votre Welper arrive à ${time}`,
      body: 'Votre réservation commence dans environ une heure.',
    };
  }
  return {
    title: welperName ? `${welperName} arrives at ${time}` : `Your Welper arrives at ${time}`,
    body: 'Your booking starts in about an hour.',
  };
}

/** Bookings due a reminder: starting in (now, now + lead]. Those accepted inside the lead get none. */
export function isReminderDue(startMs: number, nowMs: number, acceptedAt: Date | null): 'send' | 'skip' | 'wait' {
  if (startMs <= nowMs) return 'skip';
  if (startMs - nowMs > REMINDER_LEAD_MS) return 'wait';
  if (acceptedAt && startMs - acceptedAt.getTime() < REMINDER_LEAD_MS) return 'skip';
  return 'send';
}

/**
 * Sends a push + in-app reminder to both sides an hour before an accepted
 * job. Each booking is claimed with a conditional update before sending, so
 * overlapping runs (or several instances) send it once.
 */
@Injectable()
export class BookingReminderService {
  private readonly logger = new Logger(BookingReminderService.name);

  constructor(
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    private readonly notificationService: NotificationService,
    private readonly welperProfileService: WelperProfileService,
    private readonly customerProfileService: CustomerProfileService,
  ) {}

  @Cron('*/5 * * * *')
  async run(): Promise<void> {
    try {
      await this.sendDueReminders(Date.now());
    } catch (err) {
      this.logger.warn(`Booking reminders failed: ${(err as Error).message}`);
    }
  }

  async sendDueReminders(nowMs: number): Promise<number> {
    // Candidate dates around today in any Canadian zone; the exact start is checked below.
    const dates = [-1, 0, 1].map((d) => new Date(nowMs + d * DAY_MS).toISOString().slice(0, 10));
    const candidates = await this.bookingRepo.find({
      where: { status: BookingRequestStatus.ACCEPTED, reminderSentAt: IsNull(), scheduledDate: In(dates) },
      take: 500,
    });

    let sent = 0;
    for (const booking of candidates) {
      if (!booking.scheduledDate || !booking.scheduledStartTime) continue;
      const startMs = scheduledTimeToUtcMs(
        String(booking.scheduledDate).slice(0, 10),
        booking.scheduledStartTime,
        booking.timezoneOffsetMinutes ?? null,
        booking.timezoneName,
      );
      const due = isReminderDue(startMs, nowMs, booking.acceptedAt);
      if (due === 'wait') continue;
      if (!(await this.claim(booking.id))) continue;
      if (due === 'skip') continue;
      await this.notify(booking, startMs);
      sent += 1;
    }
    return sent;
  }

  private async claim(bookingId: string): Promise<boolean> {
    const result = await this.bookingRepo.update(
      { id: bookingId, reminderSentAt: IsNull() },
      { reminderSentAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  private async notify(booking: BookingRequest, startMs: number): Promise<void> {
    const [welperName, customerName] = await Promise.all([
      this.welperProfileService.findByWelperId(booking.welperId).then((p) => p.firstName ?? null).catch(() => null),
      this.customerProfileService.findByCustomerId(booking.customerId).then((p) => p.firstName ?? null).catch(() => null),
    ]);

    const targets: Array<{ userId: string; copy: (locale: Locale, time: string) => { title: string; body: string } }> = [
      { userId: booking.welperId, copy: (locale, time) => welperReminderCopy(locale, time, customerName) },
      { userId: booking.customerId, copy: (locale, time) => customerReminderCopy(locale, time, welperName) },
    ];
    for (const target of targets) {
      const locale: Locale = (await this.notificationService.resolveLocaleForUser(target.userId)) === 'fr' ? 'fr' : 'en';
      const { title, body } = target.copy(locale, startTimeLabel(startMs, booking.timezoneName, locale));
      await this.notificationService.send({
        userId: target.userId,
        category: NotificationCategory.BOOKING,
        title,
        body,
        metadata: {
          bookingId: booking.id,
          kind: 'booking_reminder',
          actionUrl: buildBookingActionUrl(getFrontendBaseUrl(), booking.id, locale),
        },
        channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
      });
    }
  }
}
