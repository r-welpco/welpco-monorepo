import { MigrationInterface, QueryRunner } from 'typeorm';

export class DirectRequestExpiry20261219000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_requests ADD COLUMN request_expires_at timestamptz');
    await runner.query("CREATE INDEX idx_pending_expiry ON booking_requests (request_expires_at) WHERE status = 'pending' AND request_expires_at IS NOT NULL");
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_requests DROP COLUMN request_expires_at');
  }
}
