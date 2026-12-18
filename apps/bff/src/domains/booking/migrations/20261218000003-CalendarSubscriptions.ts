import { MigrationInterface, QueryRunner } from 'typeorm';

export class CalendarSubscriptions20261218000003 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE calendar_subscriptions (
        user_id uuid PRIMARY KEY REFERENCES user_accounts(id) ON DELETE CASCADE,
        id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE calendar_subscriptions');
  }
}
