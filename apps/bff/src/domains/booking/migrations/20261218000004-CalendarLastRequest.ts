import { MigrationInterface, QueryRunner } from 'typeorm';

export class CalendarLastRequest20261218000004 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE calendar_subscriptions ADD COLUMN last_requested_at timestamptz');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE calendar_subscriptions DROP COLUMN last_requested_at');
  }
}
