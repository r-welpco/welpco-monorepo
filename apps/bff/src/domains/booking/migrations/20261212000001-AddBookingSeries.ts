import { MigrationInterface, QueryRunner } from 'typeorm';

/** Recurring bookings: one series row, and each visit is a booking that points to it. */
export class AddBookingSeries20261212000001 implements MigrationInterface {
  name = 'AddBookingSeries20261212000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS booking_series (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id uuid NOT NULL,
        welper_id uuid NOT NULL,
        service_offering_id uuid NOT NULL,
        first_booking_id uuid NULL,
        answers jsonb NOT NULL DEFAULT '{}'::jsonb,
        notes text NULL,
        interval_weeks smallint NOT NULL,
        start_date date NOT NULL,
        start_time time NOT NULL,
        end_time time NOT NULL,
        duration_minutes int NOT NULL,
        timezone_offset_minutes int NULL,
        timezone_name varchar(64) NULL,
        end_date date NULL,
        max_visits int NULL,
        status varchar(16) NOT NULL DEFAULT 'pending',
        excluded_dates jsonb NOT NULL DEFAULT '[]'::jsonb,
        skipped_dates jsonb NOT NULL DEFAULT '[]'::jsonb,
        confirmed_through date NOT NULL,
        confirm_reminder_sent_at timestamptz NULL,
        accepted_at timestamptz NULL,
        ended_at timestamptz NULL,
        ended_by varchar(16) NULL,
        end_reason varchar(500) NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_booking_series_status ON booking_series (status)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_booking_series_customer ON booking_series (customer_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_booking_series_welper ON booking_series (welper_id)`,
    );
    await queryRunner.query(`ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS series_id uuid NULL`);
    // One visit per series per day, however many times the generator runs.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_requests_series_date
      ON booking_requests (series_id, scheduled_date)
      WHERE series_id IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_booking_requests_series_date`);
    await queryRunner.query(`ALTER TABLE booking_requests DROP COLUMN IF EXISTS series_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS booking_series`);
  }
}
