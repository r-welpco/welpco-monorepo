import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WelperProfileViewCount } from '../entities/welper-profile-view-count.entity';
import {
  PROFILE_VIEW_SOURCES,
  ProfileViewStatsResponseDto,
  type ProfileViewSource,
} from './dto';

/**
 * SHARE-005 (BFF): fire-and-forget profile-view counting by share channel.
 *
 * Privacy rules (non-negotiable): no IP, no user agent, no viewer identity —
 * one atomic counter per (welper, src, day). `recordView` NEVER throws for
 * bad input or unknown welpers: the public endpoint always answers 204 so it
 * can't be used as a welper-id enumeration oracle.
 *
 * Only public profiles are counted, so made-up ids add no rows. The route is
 * rate limited per caller address.
 */
@Injectable()
export class ProfileViewsService {
  private readonly logger = new Logger(ProfileViewsService.name);

  constructor(
    @InjectRepository(WelperProfileViewCount)
    private readonly viewCountRepo: Repository<WelperProfileViewCount>,
  ) {}

  /** Normalize an arbitrary src string to the whitelist (else 'unknown'). Exposed for specs. */
  normalizeSrc(raw: string | undefined | null): ProfileViewSource {
    const src = (raw ?? '').trim().toLowerCase();
    return (PROFILE_VIEW_SOURCES as readonly string[]).includes(src)
      ? (src as ProfileViewSource)
      : 'unknown';
  }

  /**
   * Atomic ON CONFLICT increment. Silently swallows every failure (invalid
   * uuid, transient DB error) — the caller responds 204 regardless.
   */
  async recordView(welperId: string, rawSrc?: string): Promise<void> {
    const src = this.normalizeSrc(rawSrc);
    const day = new Date().toISOString().slice(0, 10); // UTC date
    try {
      await this.viewCountRepo.query(
        `INSERT INTO welper_profile_view_counts (welper_id, src, day, count)
         SELECT $1, $2, $3, 1
         WHERE EXISTS (SELECT 1 FROM welper_profiles WHERE welper_id = $1 AND profile_visibility = 'Public')
         ON CONFLICT (welper_id, src, day)
         DO UPDATE SET count = welper_profile_view_counts.count + 1, updated_at = CURRENT_TIMESTAMP`,
        [welperId, src, day],
      );
    } catch (err) {
      // Includes malformed welperId uuids — deliberate: 204 either way.
      this.logger.debug(`recordView swallowed error: ${(err as Error).message}`);
    }
  }

  async getStatsForWelper(welperId: string): Promise<ProfileViewStatsResponseDto> {
    // Today plus 29 prior UTC dates, using the same day boundary as recordView.
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const cutoff = new Date(now - 29 * 86_400_000).toISOString().slice(0, 10);
    const rows = await this.viewCountRepo
      .createQueryBuilder('v')
      .select('v.src', 'src')
      .addSelect('SUM(v.count)', 'total')
      .addSelect('SUM(v.count) FILTER (WHERE v.day >= :cutoff)', 'recent')
      .where('v.welper_id = :welperId AND v.day <= :today', { welperId, today, cutoff })
      .groupBy('v.src')
      .orderBy('total', 'DESC')
      .addOrderBy('v.src', 'ASC')
      .getRawMany<{ src: string; total: string; recent: string | null }>();

    const totalsBySrc = rows.map((r) => ({ src: r.src, count: Number(r.total) }));
    const last30DaysBySrc = rows
      .map((r) => ({ src: r.src, count: Number(r.recent) }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);
    return {
      total: totalsBySrc.reduce((sum, r) => sum + r.count, 0),
      last30DaysTotal: last30DaysBySrc.reduce((sum, r) => sum + r.count, 0),
      totalsBySrc,
      last30DaysBySrc,
    };
  }
}
