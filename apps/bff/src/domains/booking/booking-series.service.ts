import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from './entities/booking-request.entity';
import { BookingSeries } from './entities/booking-series.entity';
import { BookingService } from './booking.service';
import { BookingResponseDto } from './dto/booking-response.dto';
import {
  BookingSeriesResponseDto,
  BookingSeriesVisitDto,
  BookingSeriesVisitState,
  CreateBookingSeriesDto,
} from './dto/booking-series.dto';
import {
  SERIES_CONFIRM_DAYS,
  SERIES_CONFIRM_REMINDER_DAYS,
  SERIES_HORIZON_DAYS,
  SERIES_RATE_NOTICE_DAYS,
  addDays,
  seriesContinuesAfter,
  seriesDates,
  todayIn,
} from './booking-series-schedule';
import { scheduledTimeToUtcMs } from './booking-schedule-time';
import {
  formatSeriesDate,
  seriesNoticeCopy,
  type SeriesNoticeKind,
  type SeriesNoticeVars,
} from './booking-series-copy';
import { NotificationService } from '../notification/notification.service';
import { NotificationCategory } from '../notification/entities';
import { buildBookingActionUrl, getFrontendBaseUrl } from '../notification/notification-locale.helper';

const FREE_CANCELLATION_HOURS = 24;
/** A hold that could not be placed in time; the visit did not happen. */
const PAYMENT_CANCELLATION_SOURCE = 'payment_authorization_deadline';

const OPEN_STATUSES = [
  BookingRequestStatus.PENDING,
  BookingRequestStatus.ACCEPTED,
  BookingRequestStatus.IN_PROGRESS,
];
const DONE_STATUSES = [
  BookingRequestStatus.COMPLETED,
  BookingRequestStatus.PAYMENT_RELEASED,
  BookingRequestStatus.DISPUTED,
];

function isLost(booking: BookingRequest): boolean {
  return (
    booking.status === BookingRequestStatus.NO_SHOW ||
    (booking.status === BookingRequestStatus.CANCELLED &&
      booking.cancellationSource === PAYMENT_CANCELLATION_SOURCE)
  );
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

@Injectable()
export class BookingSeriesService {
  private readonly logger = new Logger(BookingSeriesService.name);
  private readonly reconciling = new Set<string>();

  constructor(
    @InjectRepository(BookingSeries)
    private readonly seriesRepo: Repository<BookingSeries>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
    private readonly bookingService: BookingService,
    private readonly notificationService: NotificationService,
  ) {}

  // ─── Customer: create ─────────────────────────────────────────────────

  async create(
    customerId: string,
    dto: CreateBookingSeriesDto,
  ): Promise<{ series: BookingSeriesResponseDto; booking: BookingResponseDto }> {
    if (dto.jobPostingId || dto.jobApplicationId) {
      throw new BadRequestException('A booking made from a job post cannot repeat');
    }
    const startDate = dto.scheduledDate.slice(0, 10);
    const endDate = dto.endDate ? dto.endDate.slice(0, 10) : null;
    if (endDate && endDate < addDays(startDate, dto.intervalWeeks * 7)) {
      throw new BadRequestException('endDate must leave room for at least two visits');
    }

    const series = await this.seriesRepo.save(
      this.seriesRepo.create({
        customerId,
        welperId: dto.welperId,
        serviceOfferingId: dto.offeringId,
        firstBookingId: null,
        answers: dto.answers ?? {},
        notes: dto.notes ?? null,
        intervalWeeks: dto.intervalWeeks,
        startDate,
        startTime: dto.scheduledStartTime,
        endTime: dto.scheduledEndTime,
        durationMinutes: dto.durationMinutes,
        timezoneOffsetMinutes: dto.timezoneOffsetMinutes ?? null,
        timezoneName: dto.timezoneName ?? null,
        endDate,
        maxVisits: dto.maxVisits ?? null,
        status: 'pending',
        excludedDates: [],
        skippedDates: [],
        confirmedThrough: addDays(startDate, SERIES_CONFIRM_DAYS),
      }),
    );

    let booking: BookingResponseDto;
    try {
      // The first visit is an ordinary request, promo code included.
      booking = await this.bookingService.create(customerId, dto, 'series');
    } catch (error) {
      await this.seriesRepo.delete(series.id);
      throw error;
    }
    await this.bookingRepo.update(booking.id, { seriesId: series.id });
    series.firstBookingId = booking.id;
    series.timezoneName = booking.timezoneName ?? series.timezoneName;
    series.answers = booking.answers ?? series.answers;
    await this.seriesRepo.save(series);
    this.logger.log(`Series ${series.id} requested by customer ${customerId} (first visit ${booking.id})`);

    return {
      series: await this.toResponse(series, customerId),
      booking: { ...booking, seriesId: series.id },
    };
  }

  // ─── Read ─────────────────────────────────────────────────────────────

  async getForUser(seriesId: string, userId: string): Promise<BookingSeriesResponseDto> {
    return this.toResponse(await this.loadForUser(seriesId, userId), userId);
  }

  private async loadForUser(seriesId: string, userId: string): Promise<BookingSeries> {
    const series = await this.seriesRepo.findOne({ where: { id: seriesId } });
    if (!series) throw new NotFoundException('Recurring booking not found');
    if (series.customerId !== userId && series.welperId !== userId) {
      throw new ForbiddenException('You are not part of this recurring booking');
    }
    return series;
  }

  // ─── Welper: accept ───────────────────────────────────────────────────

  async accept(
    seriesId: string,
    welperId: string,
    accountType: string,
    excludedDates: string[] = [],
  ): Promise<BookingSeriesResponseDto> {
    const series = await this.loadForUser(seriesId, welperId);
    if (series.welperId !== welperId) throw new ForbiddenException('Only the Welper can accept');
    if (series.status !== 'pending' || !series.firstBookingId) {
      throw new BadRequestException('This recurring booking is no longer waiting for an answer');
    }
    const later = new Set(
      seriesDates(this.pattern(series), addDays(series.startDate, 1), addDays(series.startDate, 366)),
    );
    const excluded = [...new Set(excludedDates.map((date) => date.slice(0, 10)))].filter((date) => later.has(date));
    series.excludedDates = excluded;
    await this.seriesRepo.save(series);

    await this.bookingService.accept(series.firstBookingId, welperId, accountType);
    await this.reconcile(series.id);

    if (excluded.length > 0) {
      await this.notify(series, series.customerId, 'series_dates_left_out', { dates: excluded });
    }
    return this.getForUser(seriesId, welperId);
  }

  // ─── Either side: stop ────────────────────────────────────────────────

  async stop(
    seriesId: string,
    userId: string,
    accountType: string,
    reason?: string,
  ): Promise<BookingSeriesResponseDto> {
    const series = await this.loadForUser(seriesId, userId);
    if (series.status !== 'pending' && series.status !== 'active') {
      throw new BadRequestException('This recurring booking has already ended');
    }
    const role = series.welperId === userId ? ('welper' as const) : ('customer' as const);
    const wasPending = series.status === 'pending';
    const visits = await this.bookingRepo.find({
      where: { seriesId: series.id, status: In([BookingRequestStatus.PENDING, BookingRequestStatus.ACCEPTED]) },
    });

    series.status = wasPending && role === 'welper' ? 'declined' : 'ended';
    series.endedBy = role;
    series.endReason = reason?.trim() || null;
    series.endedAt = new Date();
    await this.seriesRepo.save(series);

    const keptBookingIds: string[] = [];
    for (const visit of visits) {
      try {
        if (visit.status === BookingRequestStatus.PENDING && role === 'welper') {
          // Declining the first request tells the customer in the usual way.
          await this.bookingService.decline(visit.id, userId, reason);
          continue;
        }
        if (role === 'customer' && visit.status === BookingRequestStatus.ACCEPTED && this.hoursUntil(visit) < FREE_CANCELLATION_HOURS) {
          // Too close to cancel free of charge: left for the customer to decide.
          keptBookingIds.push(visit.id);
          continue;
        }
        await this.bookingService.cancel(visit.id, userId, accountType, reason, undefined, {
          silent: !(wasPending && role === 'customer'),
        });
      } catch (error) {
        this.logger.warn(`Series ${series.id}: could not cancel visit ${visit.id}: ${String(error)}`);
      }
    }

    if (!wasPending) {
      const other = role === 'customer' ? series.welperId : series.customerId;
      await this.notify(series, other, 'series_stopped', {}, role);
    }
    this.logger.log(`Series ${series.id} stopped by ${role} ${userId}`);
    return { ...(await this.toResponse(series, userId)), keptBookingIds };
  }

  // ─── Customer: confirm for another period ─────────────────────────────

  async confirm(seriesId: string, customerId: string): Promise<BookingSeriesResponseDto> {
    const series = await this.loadForUser(seriesId, customerId);
    if (series.customerId !== customerId) throw new ForbiddenException('Only the customer can confirm');
    if (series.status !== 'active') throw new BadRequestException('This recurring booking is not active');
    const today = todayIn(series.timezoneName);
    const from = series.confirmedThrough > today ? series.confirmedThrough : today;
    series.confirmedThrough = addDays(from, SERIES_CONFIRM_DAYS);
    series.confirmReminderSentAt = null;
    await this.seriesRepo.save(series);
    await this.reconcile(series.id);
    return this.getForUser(seriesId, customerId);
  }

  // ─── Upkeep ───────────────────────────────────────────────────────────

  /** Called after a booking is accepted, declined or cancelled through the normal endpoints. */
  async afterBookingChange(bookingId: string): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId }, select: {
      id: true,
      seriesId: true
    } });
    if (booking?.seriesId) await this.reconcile(booking.seriesId);
  }

  async reconcileAll(): Promise<{ checked: number; failed: number }> {
    const rows = await this.seriesRepo.find({ where: { status: In(['pending', 'active']) }, select: {
      id: true
    } });
    let failed = 0;
    for (const row of rows) {
      try {
        await this.reconcile(row.id);
      } catch (error) {
        failed += 1;
        this.logger.warn(`Series ${row.id}: upkeep failed: ${String(error)}`);
      }
    }
    return { checked: rows.length, failed };
  }

  /**
   * Brings one series up to date: follows the first request's answer, creates
   * the visits of the coming weeks, applies a changed rate, asks for the
   * three-month confirmation and ends the series when it is over.
   */
  async reconcile(seriesId: string): Promise<void> {
    if (this.reconciling.has(seriesId)) return;
    this.reconciling.add(seriesId);
    try {
      const series = await this.seriesRepo.findOne({ where: { id: seriesId } });
      if (!series || (series.status !== 'pending' && series.status !== 'active')) return;
      const visits = await this.bookingRepo.find({ where: { seriesId }, order: { scheduledDate: 'ASC' } });

      if (series.status === 'pending') {
        const first = visits.find((visit) => visit.id === series.firstBookingId);
        if (!first) return;
        if (first.status === BookingRequestStatus.PENDING) return;
        if (first.status === BookingRequestStatus.DECLINED) {
          await this.end(series, 'declined', 'welper', first.declineReason);
          return;
        }
        if (first.status === BookingRequestStatus.CANCELLED) {
          await this.end(series, 'ended', first.cancellationSource === 'customer' ? 'customer' : 'system', first.cancellationReason);
          return;
        }
        series.status = 'active';
        series.acceptedAt = first.acceptedAt ?? new Date();
        await this.seriesRepo.save(series);
      }

      const today = todayIn(series.timezoneName);
      const pattern = this.pattern(series);

      // Two visits in a row that did not happen end the series.
      const settled = visits.filter((visit) => DONE_STATUSES.includes(visit.status) || isLost(visit));
      if (settled.length >= 2 && settled.slice(-2).every(isLost)) {
        await this.cancelOpenVisits(series, visits);
        await this.end(series, 'ended', 'system', 'missed_visits');
        await this.notify(series, series.customerId, 'series_ended_missed', {});
        await this.notify(series, series.welperId, 'series_ended_missed', {});
        return;
      }

      // Create the visits of the coming weeks.
      const through = [addDays(today, SERIES_HORIZON_DAYS), series.confirmedThrough].sort()[0];
      const taken = new Set([
        ...visits.map(visit => visit.seriesOccurrenceDate ?? visit.scheduledDate),
        ...series.excludedDates,
        ...series.skippedDates.map((skip) => skip.date),
      ]);
      let created = 0;
      for (const date of seriesDates(pattern, addDays(today, 1), through)) {
        if (taken.has(date)) continue;
        const result = await this.bookingService.createSeriesVisit({
          seriesId: series.id,
          customerId: series.customerId,
          welperId: series.welperId,
          offeringId: series.serviceOfferingId,
          answers: series.answers,
          notes: series.notes,
          date,
          startTime: series.startTime,
          endTime: series.endTime,
          durationMinutes: series.durationMinutes,
          timezoneOffsetMinutes: series.timezoneOffsetMinutes,
          timezoneName: series.timezoneName,
        });
        if ('booking' in result) {
          created += 1;
          continue;
        }
        if (result.skipped === 'exists') continue;
        if (result.skipped !== 'payment') {
          series.skippedDates = [...series.skippedDates, { date, reason: result.skipped }];
          await this.seriesRepo.save(series);
        }
        await this.notify(series, series.customerId, 'series_visit_skipped', { dates: [date] }, date);
        await this.notify(series, series.welperId, 'series_visit_skipped', { dates: [date] }, date);
      }
      if (created > 0) this.logger.log(`Series ${series.id}: ${created} visit(s) created`);

      // A changed Welper rate reaches visits far enough away.
      const repriceFrom = addDays(today, SERIES_RATE_NOTICE_DAYS);
      let newRate: number | null = null;
      let newRateFrom: string | null = null;
      for (const visit of visits) {
        const date = String(visit.scheduledDate).slice(0, 10);
        if (visit.status !== BookingRequestStatus.ACCEPTED || date <= repriceFrom) continue;
        const rate = await this.bookingService.repriceSeriesVisit(visit.id, date);
        if (rate != null) {
          newRate = rate;
          newRateFrom = newRateFrom ?? date;
        }
      }
      if (newRate != null && newRateFrom) {
        await this.notify(
          series,
          series.customerId,
          'series_rate_changed',
          { dates: [newRateFrom], rate: newRate.toFixed(2) },
          `${newRate.toFixed(2)}:${newRateFrom}`,
        );
      }

      const hasOpenVisits = (
        await this.bookingRepo.count({ where: { seriesId, status: In(OPEN_STATUSES) } })
      ) > 0;

      // The pattern is finished.
      if (!hasOpenVisits && !seriesContinuesAfter(pattern, today)) {
        await this.end(series, 'ended', 'system', 'completed');
        return;
      }

      // Three-month confirmation.
      if (seriesContinuesAfter(pattern, series.confirmedThrough)) {
        if (today > series.confirmedThrough && !hasOpenVisits) {
          await this.end(series, 'ended', 'system', 'not_confirmed');
          await this.notify(series, series.customerId, 'series_not_confirmed', {});
          await this.notify(series, series.welperId, 'series_not_confirmed', {});
          return;
        }
        if (
          !series.confirmReminderSentAt &&
          today >= addDays(series.confirmedThrough, -SERIES_CONFIRM_REMINDER_DAYS)
        ) {
          series.confirmReminderSentAt = new Date();
          await this.seriesRepo.save(series);
          await this.notify(
            series,
            series.customerId,
            'series_confirm_needed',
            { dates: [series.confirmedThrough] },
            series.confirmedThrough,
          );
        }
      }
    } finally {
      this.reconciling.delete(seriesId);
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private pattern(series: BookingSeries) {
    return {
      startDate: String(series.startDate).slice(0, 10),
      intervalWeeks: series.intervalWeeks,
      endDate: series.endDate ? String(series.endDate).slice(0, 10) : null,
      maxVisits: series.maxVisits,
    };
  }

  private hoursUntil(visit: BookingRequest): number {
    if (!visit.scheduledDate || !visit.scheduledStartTime) return Number.POSITIVE_INFINITY;
    const startMs = scheduledTimeToUtcMs(
      String(visit.scheduledDate).slice(0, 10),
      visit.scheduledStartTime,
      visit.timezoneOffsetMinutes ?? null,
      visit.timezoneName ?? null,
    );
    return (startMs - Date.now()) / (60 * 60 * 1000);
  }

  private async end(
    series: BookingSeries,
    status: 'ended' | 'declined',
    by: string,
    reason: string | null | undefined,
  ): Promise<void> {
    series.status = status;
    series.endedBy = by;
    series.endReason = reason ? reason.slice(0, 500) : null;
    series.endedAt = new Date();
    await this.seriesRepo.save(series);
    this.logger.log(`Series ${series.id} ${status} (${by}${reason ? `: ${reason}` : ''})`);
  }

  /** Used when the system ends a series: no fee, and the reason is recorded on each visit. */
  private async cancelOpenVisits(series: BookingSeries, visits: BookingRequest[]): Promise<void> {
    for (const visit of visits) {
      if (visit.status !== BookingRequestStatus.ACCEPTED && visit.status !== BookingRequestStatus.PENDING) continue;
      try {
        if (visit.status === BookingRequestStatus.PENDING) {
          await this.bookingService.cancel(visit.id, series.customerId, 'customer', undefined, undefined, { silent: true });
        } else {
          await this.bookingService.cancel(visit.id, series.welperId, 'welper', undefined, undefined, { silent: true });
        }
        await this.bookingRepo.update(visit.id, {
          cancelledBy: null,
          cancellationSource: 'series_ended',
          cancellationReason: 'The recurring booking ended',
        });
      } catch (error) {
        this.logger.warn(`Series ${series.id}: could not cancel visit ${visit.id}: ${String(error)}`);
      }
    }
  }

  private async notify(
    series: BookingSeries,
    userId: string,
    kind: SeriesNoticeKind,
    vars: { dates?: string[]; rate?: string },
    dedupeKey?: string,
  ): Promise<void> {
    if (!series.firstBookingId) return;
    try {
      const resolved = await this.notificationService.resolveLocaleForUser(userId);
      const locale = resolved === 'fr' ? 'fr' : 'en';
      const otherRole = userId === series.customerId ? ('welper' as const) : ('customer' as const);
      const otherId = otherRole === 'welper' ? series.welperId : series.customerId;
      const copyVars: SeriesNoticeVars = {
        name: await this.bookingService.resolvePersonDisplayName(otherRole, otherId),
        dates: vars.dates?.map((date) => formatSeriesDate(date, locale)).join(', '),
        rate: vars.rate,
      };
      const copy = seriesNoticeCopy(kind, locale, copyVars);
      const actionUrl = buildBookingActionUrl(getFrontendBaseUrl(), series.firstBookingId, locale);
      await this.notificationService.send({
        userId,
        category: NotificationCategory.BOOKING,
        title: copy.title,
        body: copy.body,
        emailSubject: copy.title,
        emailHtml: `<p>${escapeHtml(copy.body)}</p><p><a href="${actionUrl}">${escapeHtml(copy.title)}</a></p>`,
        metadata: {
          bookingId: series.firstBookingId,
          seriesId: series.id,
          actionUrl,
          kind: dedupeKey ? `${kind}:${dedupeKey}` : kind,
        },
      });
    } catch (error) {
      this.logger.warn(`Series ${series.id}: could not send ${kind}: ${String(error)}`);
    }
  }

  private async toResponse(series: BookingSeries, userId: string): Promise<BookingSeriesResponseDto> {
    const role = series.welperId === userId ? 'welper' : 'customer';
    const pattern = this.pattern(series);
    const today = todayIn(series.timezoneName);
    const live = series.status === 'pending' || series.status === 'active';
    const from = series.status === 'pending' || pattern.startDate > today ? pattern.startDate : today;
    const through = addDays(from, SERIES_HORIZON_DAYS);
    const bookings = await this.bookingRepo.find({ where: { seriesId: series.id }, order: { scheduledDate: 'ASC' } });
    const byDate = new Map(bookings.map((booking) => [String(booking.scheduledDate).slice(0, 10), booking]));
    const skipped = new Set(series.skippedDates.map((skip) => skip.date));

    const dates = new Set(seriesDates(pattern, from, through));
    // A moved visit replaces its pattern entry, including after cancellation or completion.
    for (const booking of bookings) {
      if (booking.seriesOccurrenceDate) dates.delete(booking.seriesOccurrenceDate);
      if (booking.scheduledDate && booking.scheduledDate >= from) dates.add(booking.scheduledDate);
    }

    const visits: BookingSeriesVisitDto[] = [];
    for (const date of [...dates].sort()) {
      const booking = byDate.get(date);
      let state: BookingSeriesVisitState;
      if (booking) {
        if (booking.status === BookingRequestStatus.PENDING) state = 'requested';
        else if (booking.status === BookingRequestStatus.ACCEPTED || booking.status === BookingRequestStatus.IN_PROGRESS) state = 'booked';
        else if (DONE_STATUSES.includes(booking.status)) state = 'done';
        else state = 'cancelled';
      } else if (series.excludedDates.includes(date)) {
        state = 'excluded';
      } else if (skipped.has(date)) {
        state = 'skipped';
      } else if (!live || date > series.confirmedThrough) {
        continue;
      } else {
        state = (await this.bookingService.isWelperFree(series.welperId, date, series.startTime, series.endTime))
          ? 'planned'
          : 'conflict';
      }
      visits.push({
        date, state, ...(booking && { bookingId: booking.id }),
        ...(booking?.seriesOccurrenceDate && booking.scheduledStartTime && booking.scheduledEndTime &&
          (booking.seriesOccurrenceDate !== date || booking.scheduledStartTime.slice(0, 5) !== series.startTime.slice(0, 5)) && {
          originalDate: booking.seriesOccurrenceDate,
          startTime: booking.scheduledStartTime.slice(0, 5),
          endTime: booking.scheduledEndTime.slice(0, 5),
        }),
      });
    }

    const needsConfirmation =
      series.status === 'active' &&
      today >= addDays(series.confirmedThrough, -SERIES_CONFIRM_REMINDER_DAYS) &&
      seriesContinuesAfter(pattern, series.confirmedThrough);

    return {
      id: series.id,
      status: series.status,
      customerId: series.customerId,
      welperId: series.welperId,
      firstBookingId: series.firstBookingId,
      intervalWeeks: series.intervalWeeks,
      startDate: pattern.startDate,
      startTime: series.startTime.slice(0, 5),
      endTime: series.endTime.slice(0, 5),
      durationMinutes: series.durationMinutes,
      endDate: pattern.endDate,
      maxVisits: series.maxVisits,
      endedBy: series.endedBy,
      endReason: series.endReason,
      confirmBy: String(series.confirmedThrough).slice(0, 10),
      needsConfirmation,
      visits,
      canAccept: role === 'welper' && series.status === 'pending',
      canStop: live,
      canConfirm: role === 'customer' && needsConfirmation,
    };
  }
}
