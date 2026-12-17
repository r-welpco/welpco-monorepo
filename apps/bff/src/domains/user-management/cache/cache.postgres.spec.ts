import { DataSource } from 'typeorm';
import { CacheService } from './cache.service';
import { CreateAuthExpirations20261217000001 } from '../migrations/20261217000001-CreateAuthExpirations';

const url = process.env.PROMO_TEST_DATABASE_URL;
(url ? describe : describe.skip)('shared authentication state', () => {
  const first = new DataSource({ type: 'postgres', url });
  const second = new DataSource({ type: 'postgres', url });
  const migration = new CreateAuthExpirations20261217000001();
  const a = new CacheService(first);
  const b = new CacheService(second);

  beforeAll(async () => {
    await Promise.all([first.initialize(), second.initialize()]);
    const runner = first.createQueryRunner();
    try { await migration.up(runner); } finally { await runner.release(); }
  });

  afterAll(async () => {
    const runner = first.createQueryRunner();
    try { await migration.down(runner); } finally {
      await runner.release();
      await Promise.all([first.destroy(), second.destroy()]);
    }
  });

  it('shares grants and revocations without storing raw keys', async () => {
    await a.set('reset-secret', { id: 'test', authVersion: 1 }, 60);
    expect(await b.get('reset-secret')).toEqual({ id: 'test', authVersion: 1 });
    expect(await first.query("SELECT 1 FROM auth_expirations WHERE key_hash = 'reset-secret'")).toHaveLength(0);
    await b.del('reset-secret');
    expect(await a.get('reset-secret')).toBeNull();
    await b.set('revoked', true, 60);
    expect(await a.get('revoked')).toBe(true);
  });

  it('increments atomically and starts a fresh window after expiry', async () => {
    await a.set('attempts', 100, -1);
    expect(await b.get('attempts')).toBeNull();
    await Promise.all([a, b, a, b].map(worker => worker.increment('attempts', 60)));
    expect(await a.get('attempts')).toBe(4);
  });
});
