import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupportTicketReportColumns20261213000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "support_tickets"
      ADD COLUMN IF NOT EXISTS "reported_user_id" uuid,
      ADD COLUMN IF NOT EXISTS "booking_id" uuid
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "support_tickets"
      DROP COLUMN IF EXISTS "booking_id",
      DROP COLUMN IF EXISTS "reported_user_id"
    `);
  }
}
