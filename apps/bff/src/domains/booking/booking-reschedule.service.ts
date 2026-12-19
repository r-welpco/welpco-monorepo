import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { IsIn, Matches } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { BookingSeries } from './entities/booking-series.entity';
import { addDays, seriesDates } from './booking-series-schedule';
import { BookingReschedule } from './entities/booking-reschedule.entity';
import { PaymentService } from '../payment/payment.service';
import { BOOKING_HOLD_DURATION_HOURS } from './booking-pricing';
import { BookingPayment, BookingPaymentKind, BookingPaymentRecordStatus } from '../payment/entities/booking-payment.entity';
import { JobPosting } from '../job-posting/entities/job-posting.entity';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory, NotificationChannel } from '../notification/entities';
import { buildBookingActionUrl, getFrontendBaseUrl } from '../notification/notification-locale.helper';
import { BookingService } from './booking.service';
import { assertSchedule, scheduledTimeToUtcMs } from './booking-schedule-time';

export class MoveTime {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) time!: string;
}

export class MoveResponse {
  @IsIn(['accept', 'decline', 'withdraw']) action!: 'accept' | 'decline' | 'withdraw';
}

const unavailable = () => new ConflictException('This appointment can no longer be moved.');
const day = 86400000;

function localTime(instant: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
}

@Injectable()
export class BookingRescheduleService {
  private readonly logger = new Logger(BookingRescheduleService.name);

  constructor(
    private readonly db: DataSource,
    private readonly bookings: BookingService,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationService,
  ) {}

  private async load(id: string, user: string, manager?: EntityManager) {
    const booking = await (manager ?? this.db.manager).findOne(BookingRequest, {
      where: { id }, ...(manager && { lock: { mode: 'pessimistic_write' as const } }),
    });
    if (!booking) throw new NotFoundException();
    if (user !== booking.customerId && user !== booking.welperId) throw new ForbiddenException();
    return booking;
  }

  private async visitWindow(b: BookingRequest, manager: EntityManager) {
    if (!b.seriesId || !b.scheduledDate) return null;
    // Serialize approvals on neighboring visits so they cannot cross each other.
    const series = await manager.findOne(BookingSeries, {
      where: { id: b.seriesId, status: 'active' },
      ...(manager.queryRunner?.isTransactionActive && { lock: { mode: 'pessimistic_write' as const } }),
    });
    const date = b.seriesOccurrenceDate ?? b.scheduledDate;
    if (!series || !seriesDates(series, date, date).length || series.excludedDates.includes(date) ||
      series.skippedDates.some(skip => skip.date === date)) return null;

    // Respect the pattern even when the next visit hasn't been generated yet.
    const step = series.intervalWeeks * 7;
    let from = date === series.startDate ? date : addDays(date, 1 - step);
    let through = [addDays(date, step - 1), series.endDate ?? series.confirmedThrough, series.confirmedThrough].sort()[0];
    const siblings = await manager.find(BookingRequest, {
      where: { seriesId: b.seriesId }, select: { scheduledDate: true },
    });
    for (const { scheduledDate: other } of siblings) {
      if (!other) continue;
      if (other < b.scheduledDate && other >= from) from = addDays(other, 1);
      if (other > b.scheduledDate && other <= through) through = addDays(other, -1);
    }
    return { from, through };
  }

  private async eligibility(b: BookingRequest, manager: EntityManager) {
    const result = await this.evaluate(b, manager);
    return typeof result === 'string' ? null : result;
  }

  // Only booking details expose a reason. Mutations still require an eligible time window.
  private async evaluate(b: BookingRequest, manager: EntityManager) {
    if (b.status !== BookingRequestStatus.ACCEPTED || !b.scheduledDate || !b.scheduledStartTime) return null;
    const original = scheduledTimeToUtcMs(b.scheduledDate, b.scheduledStartTime, b.timezoneOffsetMinutes, b.timezoneName);
    const now = Date.now();
    if (original <= now) return null;
    if (!b.timezoneName || !b.scheduledEndTime || !b.durationMinutes) return 'schedule';
    if (original <= now + day) return 'tooLate';
    if (await manager.existsBy(JobPosting, { bookingId: b.id })) return 'marketplace';

    const window = await this.visitWindow(b, manager);
    if (b.seriesId && !window) return 'series';
    if (b.paymentAuthorizationLeaseUntil || b.paymentAuthorizationFailureCode || b.paymentAuthorizationRiskCode) return 'payment';
    const timing = this.payments.authorizationTiming(original);

    if (b.paymentAuthorizationStatus === 'scheduled') {
      if (!b.paymentAuthorizationDueAt || b.paymentAuthorizationAttemptCount || b.paymentAuthorizationLastAttemptAt ||
        b.paymentAuthorizationExpiresAt || await manager.existsBy(BookingPayment, { bookingId: b.id })) return 'payment';
      const lead = Math.max(day, original - timing.dueAt.getTime());
      const cutoff = Math.min(b.paymentAuthorizationDueAt.getTime(), original - lead);
      return cutoff > now ? { original, cutoff, lead, window, hold: null, latest: null } : 'cutoff';
    }

    if (b.paymentAuthorizationStatus !== 'authorized' || !b.paymentAuthorizationExpiresAt) return 'payment';
    const query = manager.createQueryBuilder(BookingPayment, 'p')
      .where('p.booking_id = :id', { id: b.id }).orderBy('p.created_at', 'DESC');
    if (manager.queryRunner?.isTransactionActive) query.setLock('pessimistic_write');
    const [hold, ...older] = await query.getMany();
    // The original, tax-inclusive one-hour hold is authoritative for an unchanged service.
    const minimum = Math.round(Number(b.hourlyRate) * BOOKING_HOLD_DURATION_HOURS * 100);
    if (!hold || hold.paymentKind !== BookingPaymentKind.HOLD || hold.status !== BookingPaymentRecordStatus.AUTHORIZED ||
      hold.customerId !== b.customerId || hold.welperId !== b.welperId || !hold.stripeChargeId ||
      !hold.stripePaymentIntentId || hold.currency !== 'cad' || !(minimum > 0) || hold.amountCents < minimum ||
      hold.capturedAt || hold.capturedAmountCents || hold.refundedAmountCents || hold.captureEligibleAt ||
      hold.authorizationExpiresAt?.getTime() !== b.paymentAuthorizationExpiresAt.getTime() ||
      older.some(row => row.status !== BookingPaymentRecordStatus.FAILED && row.status !== BookingPaymentRecordStatus.CANCELED)) return 'payment';

    const lead = Math.max(day, original - timing.deadlineAt.getTime());
    const cutoff = original - lead;
    const latest = this.payments.latestCoveredEnd(b.paymentAuthorizationExpiresAt) - b.durationMinutes * 60000;
    if (!(cutoff > now)) return 'cutoff';
    return original <= latest ? { original, cutoff, lead, window, hold, latest } : 'payment';
  }

  async detail(id: string, user: string) {
    const b = await this.load(id, user);
    const eligible = await this.evaluate(b, this.db.manager);
    if (!eligible || typeof eligible === 'string') {
      return { reschedule: null, rescheduleUnavailable: eligible };
    }
    const proposal = await this.db.manager.findOneBy(BookingReschedule, { bookingId: id, status: 'pending' });
    const pending = proposal && proposal.holdPaymentId === (eligible.hold?.id ?? null) &&
      proposal.expiresAt.getTime() > Date.now() ? {
      id: proposal.id, proposedStart: proposal.proposedStart, expiresAt: proposal.expiresAt,
      mine: proposal.requestedBy === user,
    } : null;
    const reschedule = {
      ...(eligible.window && { visitWindow: eligible.window }),
      pending, earliest: new Date(Date.now() + eligible.lead), originalStart: new Date(eligible.original),
      latest: eligible.latest == null ? null : new Date(eligible.latest),
      reusesHold: !!eligible.hold && user === b.customerId,
    };
    return { reschedule, rescheduleUnavailable: null };
  }

  async openings(id: string, user: string, from?: string) {
    const b = await this.load(id, user);
    const eligible = await this.eligibility(b, this.db.manager);
    if (!eligible) throw unavailable();
    const { window } = eligible;
    const slots = await this.bookings.openWindows(b.customerId, b.welperId, from ?? window?.from, b);
    if (window) slots.days = slots.days.filter(d => d.date >= window.from && d.date <= window.through);
    return slots;
  }

  private async target(manager: EntityManager, b: BookingRequest, input: MoveTime) {
    const eligible = await this.eligibility(b, manager);
    if (!eligible) throw unavailable();
    const { window } = eligible;
    if (window && (input.date < window.from || input.date > window.through)) throw unavailable();
    const zone = b.timezoneName!;
    const minutes = Number(input.time.slice(0, 2)) * 60 + Number(input.time.slice(3)) + b.durationMinutes!;
    const end = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    const offset = assertSchedule(input.date, input.time, end, b.durationMinutes!, zone);
    const start = scheduledTimeToUtcMs(input.date, input.time, offset, zone);
    if (start === eligible.original || (eligible.latest != null && start > eligible.latest)) throw unavailable();
    const fields = {
      scheduledDate: input.date, scheduledStartTime: input.time, scheduledEndTime: end, timezoneOffsetMinutes: offset,
    };
    await this.bookings.checkMoveSlot(manager, Object.assign(new BookingRequest(), b, fields));
    const now = Date.now();
    const expires = Math.min(now + day, eligible.cutoff, start - eligible.lead);
    if (expires <= now) throw unavailable();
    return { fields, original: eligible.original, start, expires, hold: eligible.hold };
  }

  async request(id: string, user: string, input: MoveTime) {
    const { b, move } = await this.db.transaction(async manager => {
      const b = await this.load(id, user, manager);
      const target = await this.target(manager, b, input);
      const repo = manager.getRepository(BookingReschedule);
      const pending = { bookingId: id, status: 'pending' as const };
      // A proposal that ran out, or that was made against a hold that has since changed, no longer blocks a new one.
      const open = await repo.findBy(pending);
      const stale = open.filter(row => row.expiresAt.getTime() <= Date.now() || row.holdPaymentId !== (target.hold?.id ?? null));
      if (stale.length) await repo.update(stale.map(row => row.id), { status: 'expired', resolvedAt: new Date() });
      if (stale.length < open.length) throw new ConflictException('A request is already pending.');
      const move = await repo.save(repo.create({
        ...pending, holdPaymentId: target.hold?.id ?? null, requestedBy: user, originalStart: new Date(target.original),
        proposedStart: new Date(target.start), expiresAt: new Date(target.expires),
      }));
      return { b, move };
    });
    await this.notify(b, move, user);
    return { id: move.id };
  }

  // Check Stripe before acquiring database locks. Recheck the same hold under lock below.
  private async verifyProposal(id: string, user: string, requestId: string) {
    const move = await this.db.manager.findOneBy(BookingReschedule, { bookingId: id, id: requestId, status: 'pending' });
    if (!move || move.expiresAt.getTime() <= Date.now()) throw unavailable();
    if (move.requestedBy === user) throw new ForbiddenException();
    if (!move.holdPaymentId) return null;
    const b = await this.load(id, user);
    const hold = (await this.eligibility(b, this.db.manager))?.hold;
    if (!hold || hold.id !== move.holdPaymentId) throw unavailable();
    await this.payments.verifyRescheduleHold(hold);
    return hold;
  }

  async respond(id: string, user: string, requestId: string, { action }: MoveResponse) {
    const verified = action === 'accept' ? await this.verifyProposal(id, user, requestId) : null;
    const { b, move } = await this.db.transaction(async manager => {
      const b = await this.load(id, user, manager);
      const move = await manager.findOne(BookingReschedule, {
        where: { bookingId: id, id: requestId, status: 'pending' }, lock: { mode: 'pessimistic_write' },
      });
      if (!move || b.status !== BookingRequestStatus.ACCEPTED || move.expiresAt.getTime() <= Date.now()) throw unavailable();
      if ((action === 'withdraw') !== (move.requestedBy === user)) throw new ForbiddenException();
      if (action === 'accept') {
        const target = await this.target(manager, b, localTime(move.proposedStart, b.timezoneName!));
        if (target.original !== move.originalStart.getTime() || target.start !== move.proposedStart.getTime() ||
          move.expiresAt.getTime() <= Date.now()) throw unavailable();
        const hold = target.hold;
        if ((hold?.id ?? null) !== move.holdPaymentId || verified?.id !== hold?.id ||
          verified?.stripePaymentIntentId !== hold?.stripePaymentIntentId ||
          verified?.stripeChargeId !== hold?.stripeChargeId || verified?.amountCents !== hold?.amountCents ||
          verified?.authorizationExpiresAt?.getTime() !== hold?.authorizationExpiresAt?.getTime()) throw unavailable();
        const { dueAt, deadlineAt } = this.payments.authorizationTiming(target.start);
        await manager.update(BookingRequest, id, {
          ...target.fields, paymentAuthorizationDeadlineAt: deadlineAt,
          ...(b.seriesId && { seriesOccurrenceDate: b.seriesOccurrenceDate ?? b.scheduledDate }),
          ...(hold ? {} : { paymentAuthorizationDueAt: dueAt }),
        });
      }
      move.status = action === 'accept' ? 'accepted' : action === 'withdraw' ? 'withdrawn' : 'declined';
      move.resolvedAt = new Date();
      await manager.save(move);
      return { b, move };
    });
    await this.notify(b, move, user);
    return { status: move.status };
  }

  async expire() {
    const due = await this.db.transaction(async manager => {
      const rows = await manager.createQueryBuilder(BookingReschedule, 'm')
        .innerJoinAndSelect('m.booking', 'b')
        .where(`m.status = 'pending' AND (m.expires_at <= CURRENT_TIMESTAMP OR b.status <> 'accepted'
          OR (b.series_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM booking_series s WHERE s.id = b.series_id AND s.status = 'active'
          ))
          OR b.payment_authorization_status IS DISTINCT FROM
            CASE WHEN m.hold_payment_id IS NULL THEN 'scheduled' ELSE 'authorized' END
          OR (m.hold_payment_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM booking_payments p WHERE p.id = m.hold_payment_id
              AND p.booking_id = b.id AND p.status = 'authorized'
          )))`)
        .setLock('pessimistic_write', undefined, ['m']).setOnLocked('skip_locked').limit(50).getMany();
      if (rows.length) await manager.update(BookingReschedule, rows.map(row => row.id), {
        status: 'expired', resolvedAt: new Date(),
      });
      return rows;
    });
    for (const row of due) {
      if (row.booking?.status === BookingRequestStatus.ACCEPTED) await this.notify(row.booking, row);
    }
    return due.length;
  }

  private async notify(b: BookingRequest, move: BookingReschedule, actor?: string) {
    for (const userId of [b.customerId, b.welperId]) {
      if (actor === userId && move.status !== 'accepted') continue;
      try {
        const locale = await this.notifications.resolveLocaleForUser(userId);
        const fr = locale === 'fr';
        const titles = {
          pending: fr ? 'Nouvel horaire proposé' : 'New time proposed',
          accepted: fr ? 'Horaire modifié' : 'Appointment rescheduled',
          withdrawn: fr ? 'Proposition retirée' : 'Time change withdrawn',
          declined: fr ? 'Proposition refusée' : 'Time change declined',
          expired: fr ? 'Proposition expirée' : 'Time change expired',
        };
        const proposed = move.status === 'pending' || move.status === 'accepted';
        const when = new Intl.DateTimeFormat(fr ? 'fr-CA' : 'en-CA', {
          timeZone: b.timezoneName!, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
        }).format(proposed ? move.proposedStart : move.originalStart);
        await this.notifications.send({
          userId, category: NotificationCategory.BOOKING, title: titles[move.status],
          body: proposed ? when : (fr ? 'Horaire maintenu · ' : 'Original time kept · ') + when,
          metadata: { bookingId: b.id, kind: 'reschedule_' + move.status + '_' + move.id,
            actionUrl: buildBookingActionUrl(getFrontendBaseUrl(), b.id, locale) },
          // A confirmed new time is worth an email; proposals and refusals stay in the app.
          channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH,
            ...(move.status === 'accepted' ? [NotificationChannel.EMAIL] : [])],
        });
      } catch (error) {
        this.logger.warn('Unable to notify about appointment change ' + move.id, error);
      }
    }
  }
}
