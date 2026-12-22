import { DataSource } from 'typeorm';
import { globSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.PROMO_TEST_DATABASE_URL;

(url ? it : it.skip)('keeps only owner choices made after the privacy release', async () => {
  const db = await new DataSource({
    type: 'postgres', url,
    migrations: globSync(join(__dirname, 'migrations', '{2026121900000[5-8],20261221000001}-*.ts')),
  }).initialize();
  const runner = db.createQueryRunner();
  await runner.startTransaction();
  try {
    await runner.query('CREATE TEMP TABLE availability_exceptions (calendar_id uuid)');
    await runner.query(`CREATE TEMP TABLE welper_profiles (
      profile_visibility text, profile_completion_status text, updated_at timestamptz
    )`);
    await runner.query(`INSERT INTO welper_profiles VALUES
      ('Private', 'Complete', '2025-01-01'), ('Public', 'Complete', '2025-01-02'),
      ('Private', 'Complete', '2026-12-20')`);
    for (const migration of db.migrations) await migration.up(runner);
    expect(await runner.query('SELECT hidden_by_owner FROM welper_profiles ORDER BY updated_at'))
      .toEqual([{ hidden_by_owner: false }, { hidden_by_owner: false }, { hidden_by_owner: true }]);
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
    await db.destroy();
  }
});
