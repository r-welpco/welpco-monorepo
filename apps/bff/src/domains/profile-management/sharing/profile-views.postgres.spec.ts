import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { WelperProfileViewCount } from '../entities/welper-profile-view-count.entity';
import { ProfileViewsService } from './profile-views.service';

const url = process.env.PROMO_TEST_DATABASE_URL;
(url ? describe : describe.skip)('Profile views in PostgreSQL', () => {
  const schema = 'views_' + randomUUID().replace(/-/g, '');
  const db = new DataSource({ type: 'postgres', url, schema, entities: [WelperProfileViewCount] });

  beforeAll(async () => {
    await db.initialize();
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.synchronize();
  });

  afterAll(async () => {
    if (db.isInitialized) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });

  it('separates owners and includes exactly 30 UTC dates with independent source rankings', async () => {
    const repo = db.getRepository(WelperProfileViewCount);
    const service = new ProfileViewsService(repo);
    const welperId = randomUUID();
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    await repo.insert([
      { welperId, day: day(0), src: 'link', count: 1 },
      { welperId, day: day(29), src: 'qr', count: 2 },
      { welperId, day: day(30), src: 'link', count: 4 },
      { welperId: randomUUID(), day: day(1), src: 'qr', count: 90 },
    ]);
    expect(await service.getStatsForWelper(welperId)).toEqual({
      total: 7, last30DaysTotal: 3,
      totalsBySrc: [{ src: 'link', count: 5 }, { src: 'qr', count: 2 }],
      last30DaysBySrc: [{ src: 'qr', count: 2 }, { src: 'link', count: 1 }],
    });
    expect(await service.getStatsForWelper(randomUUID())).toEqual({
      total: 0, last30DaysTotal: 0, totalsBySrc: [], last30DaysBySrc: [],
    });
  });
});
