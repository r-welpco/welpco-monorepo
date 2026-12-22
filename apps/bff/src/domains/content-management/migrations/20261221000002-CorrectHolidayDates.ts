import { MigrationInterface, QueryRunner } from 'typeorm';

export class CorrectHolidayDates20261221000002 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // The seed wrote dates in the machine's time zone, so a run west of UTC stored every holiday
    // one day early. Only rows exactly one day before the real date move; correct ones stay.
    await runner.query(`
      UPDATE holidays h SET date = v.date::date, updated_at = now()
      FROM (VALUES
        ('CA', NULL, 'New Year''s Day', '2025-01-01'),
        ('CA', NULL, 'Canada Day', '2025-07-01'),
        ('CA', NULL, 'Labour Day', '2025-09-01'),
        ('CA', NULL, 'Christmas Day', '2025-12-25'),
        ('CA', NULL, 'New Year''s Day', '2026-01-01'),
        ('CA', NULL, 'Canada Day', '2026-07-01'),
        ('CA', NULL, 'Labour Day', '2026-09-07'),
        ('CA', NULL, 'Christmas Day', '2026-12-25'),
        ('CA', 'ON', 'Family Day', '2025-02-17'),
        ('CA', 'ON', 'Victoria Day', '2025-05-19'),
        ('CA', 'ON', 'Thanksgiving', '2025-10-13'),
        ('CA', 'ON', 'Family Day', '2026-02-16'),
        ('CA', 'ON', 'Victoria Day', '2026-05-18'),
        ('CA', 'ON', 'Thanksgiving', '2026-10-12'),
        ('CA', 'QC', 'Fête nationale du Québec', '2025-06-24'),
        ('CA', 'QC', 'Fête nationale du Québec', '2026-06-24'),
        ('US', NULL, 'New Year''s Day', '2025-01-01'),
        ('US', NULL, 'Independence Day', '2025-07-04'),
        ('US', NULL, 'Labor Day', '2025-09-01'),
        ('US', NULL, 'Thanksgiving', '2025-11-27'),
        ('US', NULL, 'Christmas Day', '2025-12-25'),
        ('US', NULL, 'New Year''s Day', '2026-01-01'),
        ('US', NULL, 'Independence Day', '2026-07-04'),
        ('US', NULL, 'Labor Day', '2026-09-07'),
        ('US', NULL, 'Thanksgiving', '2026-11-26'),
        ('US', NULL, 'Christmas Day', '2026-12-25')
      ) AS v(country, province, name, date)
      WHERE h.country_code = v.country AND h.province_code IS NOT DISTINCT FROM v.province
        AND h.name = v.name AND h.date = v.date::date - 1
    `);

    // The list stopped at 2026. An empty table is a new database: the seed fills it, 2027 included.
    await runner.query(`
      INSERT INTO holidays (country_code, province_code, name, date)
      SELECT v.country, v.province, v.name, v.date::date
      FROM (VALUES
        ('CA', NULL, 'New Year''s Day', '2027-01-01'),
        ('CA', NULL, 'Canada Day', '2027-07-01'),
        ('CA', NULL, 'Labour Day', '2027-09-06'),
        ('CA', NULL, 'Christmas Day', '2027-12-25'),
        ('CA', 'ON', 'Family Day', '2027-02-15'),
        ('CA', 'ON', 'Victoria Day', '2027-05-24'),
        ('CA', 'ON', 'Thanksgiving', '2027-10-11'),
        ('CA', 'QC', 'Fête nationale du Québec', '2027-06-24'),
        ('US', NULL, 'New Year''s Day', '2027-01-01'),
        ('US', NULL, 'Independence Day', '2027-07-04'),
        ('US', NULL, 'Labor Day', '2027-09-06'),
        ('US', NULL, 'Thanksgiving', '2027-11-25'),
        ('US', NULL, 'Christmas Day', '2027-12-25')
      ) AS v(country, province, name, date)
      WHERE EXISTS (SELECT 1 FROM holidays)
        AND NOT EXISTS (
          SELECT 1 FROM holidays h
          WHERE h.country_code = v.country AND h.province_code IS NOT DISTINCT FROM v.province
            AND h.name = v.name AND h.date = v.date::date
        )
    `);
  }

  async down(): Promise<void> {
    // The wrong dates are not worth restoring.
  }
}
