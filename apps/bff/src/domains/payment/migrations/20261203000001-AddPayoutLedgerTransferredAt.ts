import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * When a ledger row was paid out, so Welpers can see the date on each payout.
 * Rows already transferred get their batch's execution time (or their last
 * update when the batch has none).
 */
export class AddPayoutLedgerTransferredAt20261203000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE welper_payout_ledger ADD COLUMN IF NOT EXISTS transferred_at timestamptz NULL`,
    );
    await queryRunner.query(`
      UPDATE welper_payout_ledger l
      SET transferred_at = COALESCE(
        (SELECT b.executed_at FROM payout_batches b WHERE b.id = l.payout_batch_id),
        l.updated_at
      )
      WHERE l.status = 'transferred' AND l.transferred_at IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE welper_payout_ledger DROP COLUMN IF EXISTS transferred_at`);
  }
}
