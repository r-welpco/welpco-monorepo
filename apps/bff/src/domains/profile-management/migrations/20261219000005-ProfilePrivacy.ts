import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProfilePrivacy20261219000005 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE welper_profiles ADD COLUMN hidden_by_owner boolean NOT NULL DEFAULT false');
    // Preserve existing private, completed profiles. Unfinished profiles still follow setup.
    await runner.query(`
      UPDATE welper_profiles SET hidden_by_owner = true
      WHERE profile_visibility = 'Private' AND profile_completion_status = 'Complete'
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE welper_profiles DROP COLUMN hidden_by_owner');
  }
}
