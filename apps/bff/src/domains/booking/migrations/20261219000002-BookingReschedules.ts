import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingReschedules20261219000002 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE booking_reschedule_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,
        requested_by uuid NOT NULL,
        original_start timestamptz NOT NULL,
        proposed_start timestamptz NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'pending',
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz
      );
      CREATE UNIQUE INDEX uq_booking_pending_move ON booking_reschedule_requests(booking_id) WHERE status='pending';
      CREATE INDEX idx_booking_moves ON booking_reschedule_requests(booking_id,created_at);
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE booking_reschedule_requests');
  }
}
