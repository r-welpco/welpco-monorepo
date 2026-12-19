import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { IsIn, Matches } from 'class-validator';
import { DataSource, EntityManager, LessThanOrEqual } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { BookingReschedule } from './entities/booking-reschedule.entity';
import { PaymentService } from '../payment/payment.service';
import { BookingPayment } from '../payment/entities/booking-payment.entity';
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

  private async eligibility(b: BookingRequest, manager: EntityManager) {
    if (b.status !== BookingRequestStatus.ACCEPTED || b.seriesId || !b.timezoneName ||
      !b.scheduledDate || !b.scheduledStartTime || !b.scheduledEndTime || !b.durationMinutes ||
      b.paymentAuthorizationStatus !== 'scheduled' || !b.paymentAuthorizationDueAt ||
      b.paymentAuthorizationAttemptCount || b.paymentAuthorizationLastAttemptAt ||
      b.paymentAuthorizationLeaseUntil || b.paymentAuthorizationExpiresAt || b.paymentAuthorizationFailureCode) return null;
    const original = scheduledTimeToUtcMs(b.scheduledDate, b.scheduledStartTime, null, b.timezoneName);
    const lead = Math.max(day, original - this.payments.authorizationTiming(original).dueAt.getTime());
    const cutoff = Math.min(b.paymentAuthorizationDueAt.getTime(), original - lead);
    if (cutoff <= Date.now() ||
      await manager.existsBy(JobPosting, { bookingId: b.id }) ||
      await manager.existsBy(BookingPayment, { bookingId: b.id })) return null;
    return { original, cutoff, lead };
  }

  async detail(id: string, user: string) {
    const b = await this.load(id, user);
    const eligible = await this.eligibility(b, this.db.manager);
    if (!eligible) return null;
    const proposal = await this.db.manager.findOneBy(BookingReschedule, { bookingId: id, status: 'pending' });
    const pending = proposal && proposal.expiresAt.getTime() > Date.now() ? {
      id: proposal.id, proposedStart: proposal.proposedStart, expiresAt: proposal.expiresAt,
      mine: proposal.requestedBy === user,
    } : null;
    return { pending, earliest: new Date(Date.now() + eligible.lead), originalStart: new Date(eligible.original) };
  }

  async openings(id: string, user: string, from?: string) {
    const b = await this.load(id, user);
    if (!await this.eligibility(b, this.db.manager)) throw unavailable();
    return this.bookings.openWindows(b.customerId, b.welperId, from, b);
  }

  private async target(manager: EntityManager, b: BookingRequest, input: MoveTime) {
    const eligible = await this.eligibility(b, manager);
    if (!eligible) throw unavailable();
    const zone = b.timezoneName!;
    const minutes = Number(input.time.slice(0, 2)) * 60 + Number(input.time.slice(3)) + b.durationMinutes!;
    const end = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    const offset = assertSchedule(input.date, input.time, end, b.durationMinutes!, zone);
    const start = scheduledTimeToUtcMs(input.date, input.time, offset, zone);
    if (start === eligible.original) throw unavailable();
    const fields = {
      scheduledDate: input.date, scheduledStartTime: input.time, scheduledEndTime: end, timezoneOffsetMinutes: offset,
    };
    await this.bookings.checkMoveSlot(manager, Object.assign(new BookingRequest(), b, fields));
    const now = Date.now();
    const expires = Math.min(now + day, eligible.cutoff, start - eligible.lead);
    if (expires <= now) throw unavailable();
    return { fields, original: eligible.original, start, expires };
  }

  async request(id: string, user: string, input: MoveTime) {
    const { b, move } = await this.db.transaction(async manager => {
      const b = await this.load(id, user, manager);
      const target = await this.target(manager, b, input);
      const repo = manager.getRepository(BookingReschedule);
      const pending = { bookingId: id, status: 'pending' as const };
      await repo.update({ ...pending, expiresAt: LessThanOrEqual(new Date()) }, { status: 'expired', resolvedAt: new Date() });
      if (await repo.existsBy(pending)) throw new ConflictException('A request is already pending.');
      const move = await repo.save(repo.create({
        ...pending, requestedBy: user, originalStart: new Date(target.original),
        proposedStart: new Date(target.start), expiresAt: new Date(target.expires),
      }));
      return { b, move };
    });
    await this.notify(b, move, user);
    return { id: move.id };
  }

  async respond(id: string, user: string, requestId: string, { action }: MoveResponse) {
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
        const { dueAt, deadlineAt } = this.payments.authorizationTiming(target.start);
        await manager.update(BookingRequest, id, {
          ...target.fields, paymentAuthorizationDueAt: dueAt, paymentAuthorizationDeadlineAt: deadlineAt,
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
        .where("m.status = 'pending' AND (m.expires_at <= CURRENT_TIMESTAMP OR b.status <> 'accepted' OR b.payment_authorization_status IS DISTINCT FROM 'scheduled')")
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
          channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
        });
      } catch (error) {
        this.logger.warn('Unable to notify about appointment change ' + move.id, error);
      }
    }
  }
}
