import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { OPERATIONS_REPORTS } from '../src/domains/user-management/admin/admin-operations-reports.service';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * `GET /api/admin/reports/operations/:report` against the real schema. The
 * reports are hand-written SQL, so only a real database shows whether the
 * table and column names are right.
 */
describe('Admin operations reports (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: UserAccount;
  let welper: UserAccount;
  const run = randomUUID().slice(0, 8);
  const get = (report: string, user: UserAccount = admin) =>
    request(app.getHttpServer()).get(`/api/admin/reports/operations/${report}`).set('Authorization', bearer(user));

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-or-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-or-${run}`);
  }, 30000);

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        await dataSource.getRepository(UserAccount).delete([admin, welper].filter(Boolean).map((u) => u.id));
      }
    } finally {
      await app?.close();
    }
  });

  it.each(OPERATIONS_REPORTS)('%s runs and returns well-formed tables', async (report) => {
    const res = await get(report).query({ from: '2000-01-01' }).expect(200);

    expect(res.body.report).toBe(report);
    expect(res.body.from).toBe('2000-01-01');
    expect(res.body.tables.length).toBeGreaterThan(0);
    for (const table of res.body.tables) {
      const keys = table.columns.map((column: { key: string }) => column.key);
      expect(keys.length).toBeGreaterThan(0);
      for (const row of table.rows) {
        expect(Object.keys(row)).toEqual(expect.arrayContaining(keys));
      }
    }
  });

  it.each(['week', 'category', 'city'])('booking funnel groups by %s', async (groupBy) => {
    const res = await get('booking-funnel').query({ from: '2000-01-01', groupBy }).expect(200);
    expect(res.body.tables[0].title).toBe(`By ${groupBy}`);
  });

  it('counts a new welper in the onboarding funnel and lists them as not ready', async () => {
    const res = await get('welper-onboarding').expect(200);
    const [funnel, notReady] = res.body.tables;

    expect(funnel.rows[0]).toMatchObject({ step: 'Signed up' });
    expect(funnel.rows[0].welpers).toBeGreaterThanOrEqual(1);
    const row = notReady.rows.find((candidate: { email: string }) => candidate.email === welper.email);
    expect(row).toBeDefined();
    expect(row.missing).toContain('Payout account connected');
  });

  it('lists reviews with the people involved, with and without a search', async () => {
    const http = (query: Record<string, string>) =>
      request(app.getHttpServer()).get('/api/admin/reviews').query(query).set('Authorization', bearer(admin));
    const all = await http({}).expect(200);
    for (const review of all.body.items) {
      expect(review.reviewer).toEqual(expect.objectContaining({ id: review.reviewerId }));
      expect(review.reviewee).toEqual(expect.objectContaining({ id: review.revieweeId }));
    }
    const none = await http({ search: `no-such-text-${run}` }).expect(200);
    expect(none.body.total).toBe(0);
  });

  it('rejects bad input and non-admins', async () => {
    await get('revenue').query({ from: '2026-13-45' }).expect(400);
    await get('revenue').query({ from: '2026-02-01', to: '2026-01-01' }).expect(400);
    await get('nope').expect(404);
    await get('revenue', welper).expect(403);
  });
});
