import { DataSource } from 'typeorm';
import { globSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.PROMO_TEST_DATABASE_URL;

(url ? it : it.skip)('moves only the holidays saved a day early, adds 2027 once, and skips a new database', async () => {
  const db = await new DataSource({
    type: 'postgres', url,
    migrations: globSync(join(__dirname, 'migrations', '20261221000002-*.ts')),
  }).initialize();
  const runner = db.createQueryRunner();
  const dates = (filter: string) => runner.query(`SELECT to_char(date, 'YYYY-MM-DD') AS date FROM holidays WHERE ${filter} ORDER BY date`)
    .then((rows: Array<{ date: string }>) => rows.map((row) => row.date));
  await runner.startTransaction();
  try {
    await runner.query(`CREATE TEMP TABLE holidays (
      country_code text, province_code text, name text, date date, updated_at timestamptz
    )`);
    const [migration] = db.migrations;
    await migration!.up(runner);
    expect(await dates('true')).toEqual([]);

    await runner.query(`INSERT INTO holidays VALUES
      ('CA', NULL, 'Christmas Day', '2026-12-24'), ('US', NULL, 'Christmas Day', '2026-12-25'),
      ('CA', 'ON', 'Thanksgiving', '2026-10-11'), ('CA', NULL, 'Staff party', '2026-12-24')`);
    // Twice: a second run must change nothing.
    await migration!.up(runner);
    await migration!.up(runner);
    expect(await dates("name = 'Christmas Day' AND country_code = 'CA'")).toEqual(['2026-12-25', '2027-12-25']);
    expect(await dates("name = 'Christmas Day' AND country_code = 'US'")).toEqual(['2026-12-25', '2027-12-25']);
    expect(await dates("name = 'Thanksgiving' AND province_code = 'ON'")).toEqual(['2026-10-12', '2027-10-11']);
    expect(await dates("name = 'Staff party'")).toEqual(['2026-12-24']);
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
    await db.destroy();
  }
});
