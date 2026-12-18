import { BadRequestException } from '@nestjs/common';
import { normalizeCanadianProvinceCode } from '../../common/constants/canadian-provinces';

// Default to the service region, not the device a travelling customer is using.
const SERVICE_ZONES: Record<string, string> = {
  AB: 'America/Edmonton', BC: 'America/Vancouver', MB: 'America/Winnipeg',
  NB: 'America/Moncton', NL: 'America/St_Johns', NS: 'America/Halifax',
  NT: 'America/Yellowknife', NU: 'America/Iqaluit', ON: 'America/Toronto',
  PE: 'America/Halifax', QC: 'America/Toronto', SK: 'America/Regina', YT: 'America/Whitehorse',
};

export function serviceTimeZone(region: string | undefined, fallback?: string): string {
  return SERVICE_ZONES[normalizeCanadianProvinceCode(region)] ?? fallback ?? 'America/Toronto';
}

export function assertSchedule(
  date: string, start: string, end: string, duration: number, zone: string,
): number {
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) {
    throw new BadRequestException('Invalid scheduled date');
  }
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!clock.test(start) || !clock.test(end) || end <= start) {
    throw new BadRequestException('Invalid scheduled time window');
  }
  const startMs = scheduledTimeToUtcMs(date, start, null, zone);
  const endMs = scheduledTimeToUtcMs(date, end, null, zone);
  const wallStart = Date.parse(date + 'T' + start + ':00Z');
  const wallEnd = Date.parse(date + 'T' + end + ':00Z');
  if (wallEnd - wallStart !== duration * 60_000) {
    throw new BadRequestException('durationMinutes must match the scheduled time window');
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  if (formatter.format(startMs) !== start || formatter.format(endMs) !== end ||
      endMs - startMs !== wallEnd - wallStart) {
    throw new BadRequestException('Choose a time outside the daylight saving change');
  }
  if (startMs <= Date.now()) throw new BadRequestException('Scheduled start time must be in the future');
  return (wallStart - startMs) / 60_000;
}

export function scheduledTimeToUtcMs(
  dateStr: string,
  timeStr: string,
  offsetMinutes: number | null,
  timeZone?: string | null,
): number {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.slice(0, 5).split(':').map(Number);
  if (timeZone) {
    const target = Date.UTC(year, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
    let candidate = target;
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    for (let i = 0; i < 3; i++) {
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]),
      );
      const represented = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
      );
      candidate += target - represented;
    }
    return candidate;
  }
  if (offsetMinutes != null) {
    return Date.UTC(year, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0) - offsetMinutes * 60 * 1000;
  }
  return new Date(year!, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0).getTime();
}

export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}
