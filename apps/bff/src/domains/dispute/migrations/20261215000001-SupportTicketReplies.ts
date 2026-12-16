import { MigrationInterface, QueryRunner } from 'typeorm';

export class SupportTicketReplies20261215000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE support_tickets ADD COLUMN revision integer NOT NULL DEFAULT 1');
    await runner.query(`
      CREATE TABLE support_ticket_replies (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
        author_user_id uuid NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await runner.query('CREATE INDEX "IDX_support_ticket_replies_ticket_created" ON support_ticket_replies (ticket_id, created_at)');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE support_ticket_replies');
    await runner.query('ALTER TABLE support_tickets DROP COLUMN revision');
  }
}
