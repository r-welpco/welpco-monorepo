import { MigrationInterface, QueryRunner } from 'typeorm';

export class PartialTimeOff20261218000002 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE availability_exceptions
        ADD COLUMN start_time time,
        ADD COLUMN end_time time,
        ADD CONSTRAINT time_off_window CHECK (
          (start_time IS NULL AND end_time IS NULL) OR
          (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time < end_time
            AND (end_date IS NULL OR end_date = date) AND available = false)
        )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    // Never silently convert partial time off to a full day.
    if ((await runner.query('SELECT 1 FROM availability_exceptions WHERE start_time IS NOT NULL LIMIT 1')).length) {
      throw new Error('Partial time off exists. Keep the time columns to preserve those hours.');
    }
    await runner.query('ALTER TABLE availability_exceptions DROP COLUMN start_time, DROP COLUMN end_time');
  }
}
