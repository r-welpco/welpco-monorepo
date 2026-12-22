import { MigrationInterface, QueryRunner } from 'typeorm';

export class RestoreProfileVisibility20261221000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // ProfilePrivacy marked every private, complete profile as hidden by its owner. Until that
    // release a private profile meant unfinished setup: the next setup check overwrote any choice
    // the owner had made. Rows changed after the release (2026-12-19 03:58 UTC) may hold a real
    // choice and are left alone. Visibility itself still waits for the next setup check.
    await runner.query(`
      UPDATE welper_profiles SET hidden_by_owner = false
      WHERE hidden_by_owner = true AND updated_at < '2026-12-19 03:58:00+00'
    `);
  }

  async down(): Promise<void> {
    // The earlier values cannot be told apart from real choices.
  }
}
