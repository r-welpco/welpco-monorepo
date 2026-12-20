import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { RecurringPattern } from '../entities/recurring-pattern.enum';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, In } from 'typeorm';
import { AvailabilityCalendar } from '../entities/availability-calendar.entity';
import { AvailabilityException } from '../entities/availability-exception.entity';
import { WelperProfile } from '../entities/welper-profile.entity';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';
import { CreateAvailabilityExceptionDto } from './dto/create-availability-exception.dto';
import { EventPublisherService } from '../events/event-publisher.service';
import { DayOfWeek } from '../entities/day-of-week.enum';
import { toUtcDateOnly } from '../../../common/date-only.util';
import {
  WEEKLY_AVAILABILITY_DAY_ORDER,
  type WeeklyAvailabilityDayScheduleDto,
  type WeeklyAvailabilitySummaryDto,
} from './dto/weekly-availability-summary.dto';

const DAY_NAMES: DayOfWeek[] = [
  'Sunday' as DayOfWeek,
  'Monday' as DayOfWeek,
  'Tuesday' as DayOfWeek,
  'Wednesday' as DayOfWeek,
  'Thursday' as DayOfWeek,
  'Friday' as DayOfWeek,
  'Saturday' as DayOfWeek,
];

/** Normalize time string to HH:mm for comparison */
function toHHmm(t: string): string {
  return typeof t === 'string' && t.length >= 5 ? t.slice(0, 5) : t;
}

function effectiveOn(slot: AvailabilityCalendar, date: string): boolean {
  return (!slot.effectiveDateStart || new Date(slot.effectiveDateStart).toISOString().slice(0, 10) <= date) &&
    (!slot.effectiveDateEnd || new Date(slot.effectiveDateEnd).toISOString().slice(0, 10) >= date);
}

function onDate(day: AvailabilityException, date: string): boolean {
  const start = new Date(day.date).toISOString().slice(0, 10);
  const end = day.endDate ? new Date(day.endDate).toISOString().slice(0, 10) : start;
  return start <= date && date <= end;
}

type Window = { startTime: string; endTime: string };

/** Closed-open intervals: a job ending when a block starts still fits. */
export function excludeTime(windows: Window[], start: string, end: string): Window[] {
  return windows.flatMap((slot) => {
    if (start >= slot.endTime || end <= slot.startTime) return [slot];
    const parts: Window[] = [];
    if (slot.startTime < start) parts.push({ ...slot, endTime: start });
    if (slot.endTime > end) parts.push({ ...slot, startTime: end });
    return parts;
  });
}

/** The profile editor represents one weekly pattern and one pair of date limits. */
export function weeklyScheduleState(rows: AvailabilityCalendar[]) {
  const dates = (row: AvailabilityCalendar) => [row.effectiveDateStart, row.effectiveDateEnd]
    .map((date) => date ? new Date(date).toISOString().slice(0, 10) : '').join('/');
  const bounds = rows.length ? dates(rows[0]) : '';
  const readOnly = rows.some((row) =>
    !row.available || row.recurringPattern !== RecurringPattern.WEEKLY || dates(row) !== bounds ||
    [row.startTime, row.endTime].some((time) => !/^\d{2}:\d{2}(?::00(?:\.0+)?)?$/.test(time)));
  // Stable across result ordering and Postgres HH:mm:ss vs newly inserted HH:mm.
  const keys = rows.map((row) => [
    row.id, row.dayOfWeek, toHHmm(row.startTime), toHHmm(row.endTime),
    row.recurringPattern, dates(row), row.available,
  ].join('|')).sort();
  return { readOnly, revision: createHash('sha256').update(JSON.stringify(keys)).digest('hex') };
}

@Injectable()
export class AvailabilityService {
  constructor(
    @InjectRepository(AvailabilityCalendar)
    private availabilityRepository: Repository<AvailabilityCalendar>,
    @InjectRepository(AvailabilityException)
    private exceptionRepository: Repository<AvailabilityException>,
    @InjectRepository(WelperProfile)
    private welperProfileRepository: Repository<WelperProfile>,
    private eventPublisher: EventPublisherService,
  ) {}

  async findByWelperId(
    welperId: string,
    page: number = 1,
    limit: number | null = 20,
    dayOfWeek?: string,
    available?: boolean,
  ): Promise<{ data: AvailabilityCalendar[]; total: number; page: number; limit: number; totalPages: number }> {
    const where: any = { welperId };
    if (dayOfWeek) {
      where.dayOfWeek = dayOfWeek;
    }
    if (available !== undefined) {
      where.available = available;
    }

    const [data, total] = await this.availabilityRepository.findAndCount({
      where,
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
      ...(limit == null ? {} : { skip: (page - 1) * limit, take: limit }),
    });

    return {
      data,
      total,
      page,
      limit: limit ?? total,
      totalPages: limit == null ? 1 : Math.ceil(total / limit),
    };
  }

  /**
   * Build a comparable logical key for a calendar or DTO so we can match "same slot"
   * without relying on database id. Keep IDs stable for unchanged weekly hours.
   */
  private slotKey(
    source:
      | AvailabilityCalendar
      | (UpdateAvailabilityDto & { effectiveDateStart?: string | null; effectiveDateEnd?: string | null }),
  ): string {
    const dayOfWeek = source.dayOfWeek;
    const startTime =
      typeof source.startTime === 'string' && source.startTime.length > 5
        ? source.startTime.slice(0, 5)
        : source.startTime;
    const endTime =
      typeof source.endTime === 'string' && source.endTime.length > 5
        ? source.endTime.slice(0, 5)
        : source.endTime;
    const recurringPattern = source.recurringPattern;
    const effectiveDateStart =
      source.effectiveDateStart != null
        ? (typeof source.effectiveDateStart === 'string'
            ? source.effectiveDateStart.slice(0, 10)
            : new Date(source.effectiveDateStart).toISOString().slice(0, 10))
        : '';
    const effectiveDateEnd =
      source.effectiveDateEnd != null
        ? (typeof source.effectiveDateEnd === 'string'
            ? source.effectiveDateEnd.slice(0, 10)
            : new Date(source.effectiveDateEnd).toISOString().slice(0, 10))
        : '';
    const available = source.available !== undefined ? source.available : true;
    return `${dayOfWeek}|${startTime}|${endTime}|${recurringPattern}|${effectiveDateStart}|${effectiveDateEnd}|${available}`;
  }

  async update(
    welperId: string,
    updateDto: UpdateAvailabilityDto[],
    userId: string,
    editor?: { revision?: string },
  ): Promise<AvailabilityCalendar[]> {
    // Verify ownership
    if (welperId !== userId) {
      throw new ForbiddenException('You can only update your own availability');
    }

    const saved = await this.availabilityRepository.manager.transaction(async (manager) => {
      await this.lockSchedule(manager, welperId);
      return this.replaceHours(manager.getRepository(AvailabilityCalendar), welperId, updateDto, editor);
    });
    await this.eventPublisher.publishAvailabilityUpdated({ welperId, timestamp: new Date().toISOString() });
    return saved;
  }

  // Serialize schedule changes and reservations even when no bookings exist yet.
  async lockSchedule(manager: EntityManager, welperId: string): Promise<void> {
    const profile = await manager.findOne(WelperProfile, {
      where: { welperId },
      select: { welperId: true },
      lock: { mode: 'pessimistic_write' },
    });
    if (!profile) throw new NotFoundException('Welper profile not found');
  }

  private async replaceHours(
    slots: Repository<AvailabilityCalendar>,
    welperId: string,
    updateDto: UpdateAvailabilityDto[],
    editor?: { revision?: string },
  ): Promise<AvailabilityCalendar[]> {
    const existingCalendars = await slots.find({
      where: { welperId },
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });

    if (editor) {
      const current = weeklyScheduleState(existingCalendars);
      if (current.readOnly || (editor.revision !== undefined && editor.revision !== current.revision) ||
          (!editor.revision && existingCalendars.length > 100)) {
        throw new ConflictException('Reload your weekly hours before saving');
      }
      // Older native clients omit the date limits. Never widen their saved schedule.
      const first = existingCalendars[0];
      if (first) {
        for (const slot of updateDto) {
          if (first.effectiveDateStart) slot.effectiveDateStart ??= new Date(first.effectiveDateStart).toISOString().slice(0, 10);
          if (first.effectiveDateEnd) slot.effectiveDateEnd ??= new Date(first.effectiveDateEnd).toISOString().slice(0, 10);
        }
      }
    }

    const usedExistingIds = new Set<string>();
    const matchedIncomingKeys = new Set<string>();

    // Match each incoming slot to an existing calendar by key (1:1); mark existing as "kept"
    for (const dto of updateDto) {
      const key = this.slotKey(dto as any);
      const existing = existingCalendars.find(
        (c) => !usedExistingIds.has(c.id) && this.slotKey(c) === key,
      );
      if (existing) {
        usedExistingIds.add(existing.id);
        matchedIncomingKeys.add(key);
      }
    }

    const toDelete = existingCalendars.filter((c) => !usedExistingIds.has(c.id));
    // Delete only the calendars that are no longer in the schedule
    if (toDelete.length > 0) {
      await slots.remove(toDelete);
    }

    const toInsert = updateDto.filter((dto) => !matchedIncomingKeys.has(this.slotKey(dto as any)));
    const kept = existingCalendars.filter((c) => usedExistingIds.has(c.id));

    const newCalendars = toInsert.map((dto) =>
      slots.create({
        ...dto,
        welperId,
        available: dto.available !== undefined ? dto.available : true,
        effectiveDateStart: dto.effectiveDateStart
          ? new Date(dto.effectiveDateStart)
          : null,
        effectiveDateEnd: dto.effectiveDateEnd
          ? new Date(dto.effectiveDateEnd)
          : null,
      }),
    );

    const inserted =
      newCalendars.length > 0 ? await slots.save(newCalendars) : [];

    const saved = [...kept, ...inserted].sort(
      (a, b) =>
        (a.dayOfWeek as string).localeCompare(b.dayOfWeek as string) ||
        (a.startTime as string).localeCompare(b.startTime as string),
    );

    return saved;
  }

  /**
   * Check if the welper is available for the given date and time window.
   * Returns true if at least one availability slot covers [startTime, endTime] on that date
   * and no exception blocks it.
   *
   * Ad-hoc-only welpers (profile `availabilityAdHocOnly === true` with no `available: true`
   * calendar rows at all) have no weekly hours to match, so the weekly-slot requirement is
   * skipped for them (Phase 3 W1). Blackout exceptions still apply, and the caller still runs
   * its conflict check against the welper's other bookings. Welpers with weekly rows are
   * unaffected, even if they are also flagged ad-hoc.
   */
  async isSlotAvailable(
    welperId: string,
    date: string,
    startTime: string,
    endTime: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const slots = manager?.getRepository(AvailabilityCalendar) ?? this.availabilityRepository;
    const profiles = manager?.getRepository(WelperProfile) ?? this.welperProfileRepository;
    const exceptions = manager?.getRepository(AvailabilityException) ?? this.exceptionRepository;
    const dateObj = new Date(date + 'T12:00:00Z');
    const dayIndex = dateObj.getUTCDay();
    const dayOfWeek = DAY_NAMES[dayIndex];
    const reqStart = toHHmm(startTime);
    const reqEnd = toHHmm(endTime);

    const calendars = await slots.find({
      where: { welperId, dayOfWeek, available: true },
    });

    const dateOnly = date.slice(0, 10);
    const slotMatches = calendars.some((slot) => effectiveOn(slot, dateOnly) &&
      toHHmm(slot.startTime) <= reqStart && toHHmm(slot.endTime) >= reqEnd);
    if (!slotMatches && !(await this.isAdHocOnlyWithoutWeeklyHours(welperId, calendars, slots, profiles))) {
      return false;
    }

    const daysOff = await exceptions.find({ where: { welperId, available: false } });
    return !daysOff.some((day) => onDate(day, dateOnly) &&
      (!day.startTime || !day.endTime || (toHHmm(day.startTime) < reqEnd && toHHmm(day.endTime) > reqStart)));
  }

  /** Load the whole picker with two reads, including dates with no hours. */
  async workingHours(profile: WelperProfile, dates: string[]) {
    const welperId = profile.welperId;
    const [hours, daysOff] = await Promise.all([
      this.availabilityRepository.find({ where: { welperId, available: true }, order: { startTime: 'ASC' } }),
      this.exceptionRepository.find({ where: { welperId, available: false } }),
    ]);
    const flexible = profile.availabilityAdHocOnly && hours.length === 0;
    const days = dates.map((date) => {
      const weekday = DAY_NAMES[new Date(date + 'T12:00Z').getUTCDay()];
      let windows = flexible
        ? [{ startTime: '00:00', endTime: '23:59' }]
        : hours.filter((slot) => slot.dayOfWeek === weekday && effectiveOn(slot, date))
            .map((slot) => ({ startTime: toHHmm(slot.startTime), endTime: toHHmm(slot.endTime) }));
      for (const block of daysOff) {
        if (!onDate(block, date)) continue;
        windows = block.startTime && block.endTime
          ? excludeTime(windows, toHHmm(block.startTime), toHHmm(block.endTime))
          : [];
      }
      return { date, windows };
    });
    return { flexible, days };
  }

  /**
   * True when the welper takes ad-hoc requests only and has no weekly hours: profile flag set
   * and zero `available: true` calendar rows on any day. Only consulted after the weekly-slot
   * match failed, so welpers with matching hours never pay for the extra queries.
   */
  private async isAdHocOnlyWithoutWeeklyHours(
    welperId: string,
    sameDayAvailableRows: AvailabilityCalendar[],
    slots: Repository<AvailabilityCalendar>,
    profiles: Repository<WelperProfile>,
  ): Promise<boolean> {
    // Rows on the requested weekday mean the welper keeps weekly hours: today's behaviour.
    if (sameDayAvailableRows.length > 0) return false;
    const profile = await profiles.findOne({
      where: { welperId },
      select: {
        welperId: true,
        availabilityAdHocOnly: true
      },
    });
    if (profile?.availabilityAdHocOnly !== true) return false;
    const availableRows = await slots.count({
      where: { welperId, available: true },
    });
    return availableRows === 0;
  }

  // Older clients send the first weekly slot ID. New clients use the stable schedule ID.
  private async ownsCalendar(welperId: string, calendarId: string): Promise<boolean> {
    return calendarId === welperId || !!(await this.availabilityRepository.findOne({
      where: { id: calendarId, welperId },
    }));
  }

  async findExceptionsByWelperId(welperId: string, calendarId?: string): Promise<AvailabilityException[]> {
    if (calendarId && !(await this.ownsCalendar(welperId, calendarId))) return [];
    return this.exceptionRepository.find({ where: { welperId }, order: { date: 'DESC' } });
  }

  async createException(welperId: string, dto: CreateAvailabilityExceptionDto): Promise<AvailabilityException> {
    if (!(await this.ownsCalendar(welperId, dto.calendarId))) {
      throw new NotFoundException('Availability calendar not found or access denied');
    }
    const date = toUtcDateOnly(dto.date);
    const endDate = dto.endDate ? toUtcDateOnly(dto.endDate) : null;
    if (!date || (dto.endDate && !endDate)) {
      throw new BadRequestException('Dates must be YYYY-MM-DD');
    }
    if (endDate && endDate < date) {
      throw new BadRequestException('The end date must be on or after the start date');
    }
    const { startTime, endTime } = dto;
    if (startTime != null || endTime != null) {
      if (!startTime || !endTime || startTime >= endTime || dto.available ||
          (endDate && endDate.getTime() !== date.getTime())) {
        throw new BadRequestException('Choose a start and a later end time on one day');
      }
    }
    return this.exceptionRepository.manager.transaction(async (manager) => {
      await this.lockSchedule(manager, welperId);
      return manager.getRepository(AvailabilityException).save({
        welperId, date, endDate, startTime: startTime ?? null, endTime: endTime ?? null, available: dto.available, reason: dto.reason ?? null,
      });
    });
  }

  async takesRequestsWithoutHours(welperId: string): Promise<boolean> {
    return (await this.welperProfileRepository.findOne({
      where: { welperId }, select: { availabilityAdHocOnly: true },
    }))?.availabilityAdHocOnly === true;
  }

  /**
   * Batch weekly availability for customer-facing search/booking UI.
   * A day is active when the welper has at least one `available: true` slot on that weekday.
   */
  async getWeeklySummariesForWelpers(
    welperIds: string[],
  ): Promise<Map<string, WeeklyAvailabilitySummaryDto>> {
    const uniqueIds = [...new Set(welperIds.filter(Boolean))];
    const result = new Map<string, WeeklyAvailabilitySummaryDto>();
    if (uniqueIds.length === 0) {
      return result;
    }

    const profiles = await this.welperProfileRepository.find({
      where: { welperId: In(uniqueIds) },
      select: {
        welperId: true,
        availabilityAdHocOnly: true
      },
    });
    const adHocOnlyByWelperId = new Map(
      profiles.map((p) => [p.welperId, p.availabilityAdHocOnly === true]),
    );

    const calendars = await this.availabilityRepository.find({
      where: { welperId: In(uniqueIds), available: true },
      select: {
        welperId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true
      },
    });

    const slotsByWelperDay = new Map<string, Map<string, WeeklyAvailabilityDayScheduleDto['slots']>>();
    for (const cal of calendars) {
      const dayKey = cal.dayOfWeek as string;
      const byDay = slotsByWelperDay.get(cal.welperId) ?? new Map();
      const slots = byDay.get(dayKey) ?? [];
      slots.push({
        startTime: toHHmm(cal.startTime as string),
        endTime: toHHmm(cal.endTime as string),
      });
      byDay.set(dayKey, slots);
      slotsByWelperDay.set(cal.welperId, byDay);
    }

    for (const welperId of uniqueIds) {
      const adHocOnly = adHocOnlyByWelperId.get(welperId) === true && !slotsByWelperDay.has(welperId);
      const byDay = slotsByWelperDay.get(welperId) ?? new Map();
      const schedule = WEEKLY_AVAILABILITY_DAY_ORDER.map((day) => {
        const slots = [...(byDay.get(day) ?? [])].sort((a, b) =>
          a.startTime.localeCompare(b.startTime),
        );
        return { slots };
      });
      result.set(welperId, {
        adHocOnly,
        days: schedule.map((day) => day.slots.length > 0),
        schedule,
      });
    }

    return result;
  }

  async deleteException(welperId: string, exceptionId: string): Promise<void> {
    const exception = await this.exceptionRepository.findOne({ where: { id: exceptionId } });
    if (!exception) throw new NotFoundException('Availability exception not found');
    if (exception.welperId !== welperId) {
      throw new ForbiddenException('You can only delete your own availability exceptions');
    }
    await this.exceptionRepository.remove(exception);
  }
}
