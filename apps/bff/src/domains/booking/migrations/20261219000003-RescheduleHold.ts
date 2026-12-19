import { MigrationInterface, QueryRunner } from 'typeorm';

export class RescheduleHold20261219000003 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_reschedule_requests ADD COLUMN hold_payment_id uuid');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE booking_reschedule_requests DROP COLUMN hold_payment_id');
  }
}
