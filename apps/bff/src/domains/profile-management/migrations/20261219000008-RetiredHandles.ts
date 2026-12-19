import { MigrationInterface, QueryRunner } from 'typeorm';

export class RetiredHandles20261219000008 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // A profile link stays reserved after its account is erased, so a printed card or QR code
    // never opens someone else's profile. Only a hash is kept: the link itself is personal data.
    await runner.query(`
      CREATE TABLE IF NOT EXISTS retired_welper_handles (
        handle_hash char(64) PRIMARY KEY,
        retired_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE IF EXISTS retired_welper_handles');
  }
}
