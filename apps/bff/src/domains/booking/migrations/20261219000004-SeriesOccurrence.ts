import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeriesOccurrence20261219000004 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS series_occurrence_date date');
    await runner.query(`
      CREATE UNIQUE INDEX uq_booking_requests_series_occurrence
      ON booking_requests (series_id, COALESCE(series_occurrence_date, scheduled_date))
      WHERE series_id IS NOT NULL
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_requests DROP COLUMN series_occurrence_date');
  }
}
