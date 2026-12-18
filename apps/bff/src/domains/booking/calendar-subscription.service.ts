import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DataSource } from 'typeorm';
import { isValidIanaTimeZone, scheduledTimeToUtcMs } from './booking-schedule-time';

interface Visit {
  id: string | null;
  day: string;
  start: string;
  finish: string;
  zone: string;
  updated: Date;
}

function utc(time: Date | number) {
  return new Date(time).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

@Injectable()
export class CalendarSubscriptionService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  // The random subscription ID can be revoked. A database read alone cannot produce a working URL.
  private signature(id: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update('welpco/calendar/v1/' + id).digest('base64url');
  }

  async get(userId: string) {
    const [row] = await this.db.query('SELECT id FROM calendar_subscriptions WHERE user_id = $1', [userId]);
    return { key: row ? row.id + '.' + this.signature(row.id) : null };
  }

  async enable(userId: string) {
    await this.db.query('INSERT INTO calendar_subscriptions (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
    return this.get(userId);
  }

  async revoke(userId: string) {
    await this.db.query('DELETE FROM calendar_subscriptions WHERE user_id = $1', [userId]);
    return { key: null };
  }

  async feed(key: unknown) {
    const parts = typeof key === 'string' && /^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([\w-]{43})$/.exec(key);
    if (!parts || !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(this.signature(parts[1])))) {
      throw new NotFoundException();
    }

    // A left join distinguishes a valid, empty calendar from a revoked subscription.
    const visits: Visit[] = await this.db.query(`
      SELECT b.id, b.scheduled_date::text AS day, b.scheduled_start_time AS start,
             b.scheduled_end_time AS finish, b.timezone_name AS zone, b.updated_at AS updated
      FROM calendar_subscriptions s
      JOIN user_accounts u ON u.id = s.user_id AND u.status = 'Active'
      LEFT JOIN booking_requests b ON (b.customer_id = s.user_id OR b.welper_id = s.user_id)
        AND b.status IN ('accepted', 'in_progress') AND b.scheduled_date >= CURRENT_DATE - 1
      WHERE s.id = $1
      ORDER BY b.scheduled_date, b.scheduled_start_time, b.id
    `, [parts[1]]);
    if (!visits.length) throw new NotFoundException();

    const now = Date.now();
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Welpco//Visits//EN', 'X-WR-CALNAME:Welpco'];
    for (const visit of visits) {
      if (!visit.id || !visit.start || !visit.finish || !visit.zone || !isValidIanaTimeZone(visit.zone)) continue;
      const start = scheduledTimeToUtcMs(visit.day, visit.start, null, visit.zone);
      const end = scheduledTimeToUtcMs(visit.day, visit.finish, null, visit.zone);
      if (end <= now || end <= start) continue;
      // Use the same UID as the one-time export. Only times and opaque identifiers leave Welpco.
      lines.push('BEGIN:VEVENT', 'UID:' + visit.id + '@welpco.com', 'DTSTAMP:' + utc(visit.updated),
        'DTSTART:' + utc(start), 'DTEND:' + utc(end), 'SUMMARY:Welpco', 'CLASS:PRIVATE', 'END:VEVENT');
    }
    return [...lines, 'END:VCALENDAR', ''].join('\r\n');
  }
}
