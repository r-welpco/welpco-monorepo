import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuthExpirations20261217000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE auth_expirations (
      key_hash text PRIMARY KEY,
      value jsonb NOT NULL,
      expires_at timestamptz NOT NULL
    )`);
    await runner.query('CREATE INDEX auth_expirations_expiry ON auth_expirations (expires_at)');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE auth_expirations');
  }
}
