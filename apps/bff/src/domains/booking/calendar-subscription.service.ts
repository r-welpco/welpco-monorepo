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
  // The account's auth version is part of it, so a password change or reset ends the link.
  private signature(id: string, authVersion: number) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update('welpco/calendar/v1/' + id + (authVersion ? '/' + authVersion : '')).digest('base64url');
  }

  async get(userId: string) {
    const [row] = await this.db.query(
      `SELECT s.id, s.last_requested_at, u.auth_version FROM calendar_subscriptions s
       JOIN user_accounts u ON u.id = s.user_id WHERE s.user_id = $1`, [userId],
    );
    return {
      key: row ? row.id + '.' + this.signature(row.id, row.auth_version) : null,
      lastRequestedAt: row?.last_requested_at ?? null,
    };
  }

  async enable(userId: string) {
    await this.db.query('INSERT INTO calendar_subscriptions (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
    return this.get(userId);
  }

  async revoke(userId: string) {
    await this.db.query('DELETE FROM calendar_subscriptions WHERE user_id = $1', [userId]);
    return { key: null, lastRequestedAt: null };
  }

  async feed(key: unknown) {
    const parts = typeof key === 'string' && /^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([\w-]{43})$/.exec(key);
    if (!parts) throw new NotFoundException();
    const [owner] = await this.db.query(
      `SELECT u.auth_version FROM calendar_subscriptions s
       JOIN user_accounts u ON u.id = s.user_id WHERE s.id = $1`, [parts[1]],
    );
    if (!owner || !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(this.signature(parts[1], owner.auth_version)))) {
      throw new NotFoundException();
    }

    // A left join distinguishes a valid, empty calendar from a revoked subscription.
    const visits: Visit[] = await this.db.query(`
      WITH subscription AS (
        UPDATE calendar_subscriptions s SET last_requested_at = statement_timestamp()
        FROM user_accounts u
        WHERE s.id = $1 AND u.id = s.user_id AND u.status = 'Active'
        RETURNING s.user_id
      )
      SELECT b.id, b.scheduled_date::text AS day, b.scheduled_start_time AS start,
             b.scheduled_end_time AS finish, b.timezone_name AS zone, b.updated_at AS updated
      FROM subscription s
      LEFT JOIN booking_requests b ON (b.customer_id = s.user_id OR b.welper_id = s.user_id)
        AND b.status IN ('accepted', 'in_progress') AND b.scheduled_date >= CURRENT_DATE - 1
      ORDER BY b.scheduled_date, b.scheduled_start_time, b.id
    `, [parts[1]]);
    if (!visits.length) throw new NotFoundException();

    const now = Date.now();
    const frontend = this.config.get<string>('FRONTEND_URL')?.trim();
    const web = frontend && URL.canParse(frontend) ? new URL(frontend) : null;
    const includeUrl = web && (web.protocol === 'https:' || (web.protocol === 'http:' && web.hostname === 'localhost'));
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Welpco//Visits//EN', 'X-WR-CALNAME:Welpco'];
    for (const visit of visits) {
      if (!visit.id || !visit.start || !visit.finish || !visit.zone || !isValidIanaTimeZone(visit.zone)) continue;
      const start = scheduledTimeToUtcMs(visit.day, visit.start, null, visit.zone);
      const end = scheduledTimeToUtcMs(visit.day, visit.finish, null, visit.zone);
      if (end <= now || end <= start) continue;
      // Use the same UID as the one-time export. Only times and opaque identifiers leave Welpco.
      lines.push('BEGIN:VEVENT', 'UID:' + visit.id + '@welpco.com', 'DTSTAMP:' + utc(visit.updated),
        'DTSTART:' + utc(start), 'DTEND:' + utc(end), 'SUMMARY:Welpco', 'CLASS:PRIVATE');
      // Only link to the normal, authenticated visit page. Never include the subscription key.
      if (includeUrl) {
        // URL.origin and the UUID are ASCII. Allow for the continuation space (RFC 5545).
        const property = 'URL:' + web.origin + '/dashboard/bookings/' + visit.id;
        lines.push(property.match(/.{1,74}/g)!.join('\r\n '));
      }
      lines.push('END:VEVENT');
    }
    return [...lines, 'END:VCALENDAR', ''].join('\r\n');
  }
}
