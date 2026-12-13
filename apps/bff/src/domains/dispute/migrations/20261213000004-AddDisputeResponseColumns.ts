import { MigrationInterface, QueryRunner } from 'typeorm';

/** The other party's answer to a dispute: one message, optional attachments. */
export class AddDisputeResponseColumns20261213000004 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "disputes"
      ADD COLUMN IF NOT EXISTS "response_text" text,
      ADD COLUMN IF NOT EXISTS "response_evidence" jsonb,
      ADD COLUMN IF NOT EXISTS "responded_at" timestamptz
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "disputes"
      DROP COLUMN IF EXISTS "responded_at",
      DROP COLUMN IF EXISTS "response_evidence",
      DROP COLUMN IF EXISTS "response_text"
    `);
  }
}
