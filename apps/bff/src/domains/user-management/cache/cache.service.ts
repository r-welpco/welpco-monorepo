import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';

// Shared by all API instances. Never persist raw reset tokens, emails or IPs as keys.
function hash(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

@Injectable()
export class CacheService {
  constructor(private readonly db: DataSource) {}

  async get<T>(key: string): Promise<T | null> {
    const rows: { value: T }[] = await this.db.query(
      'SELECT value FROM auth_expirations WHERE key_hash = $1 AND expires_at > now()',
      [hash(key)],
    );
    return rows[0]?.value ?? null;
  }

  async set(key: string, value: unknown, ttl: number): Promise<void> {
    await this.db.query(
      `INSERT INTO auth_expirations (key_hash, value, expires_at)
       VALUES ($1, $2::jsonb, now() + make_interval(secs => $3))
       ON CONFLICT (key_hash) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
      [hash(key), JSON.stringify(value), ttl],
    );
  }

  async del(key: string): Promise<void> {
    await this.db.query('DELETE FROM auth_expirations WHERE key_hash = $1', [hash(key)]);
  }

  async increment(key: string, ttl: number): Promise<number> {
    // Clean up a bounded batch on writes. An active window keeps its original deadline.
    const rows: { value: number }[] = await this.db.query(
      `WITH cleanup AS (
         DELETE FROM auth_expirations WHERE key_hash IN (
           SELECT key_hash FROM auth_expirations WHERE expires_at <= now() AND key_hash <> $1
           ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED
         )
       )
       INSERT INTO auth_expirations AS a (key_hash, value, expires_at)
       VALUES ($1, '1'::jsonb, now() + make_interval(secs => $2))
       ON CONFLICT (key_hash) DO UPDATE SET
         value = CASE WHEN a.expires_at <= now() THEN EXCLUDED.value ELSE to_jsonb(a.value::int + 1) END,
         expires_at = CASE WHEN a.expires_at <= now() THEN EXCLUDED.expires_at ELSE a.expires_at END
       RETURNING value`,
      [hash(key), ttl],
    );
    return rows[0].value;
  }
}
