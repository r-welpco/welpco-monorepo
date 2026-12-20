import { MigrationInterface, QueryRunner } from 'typeorm';

export class CalendarPalette20261220000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE welper_profiles ADD COLUMN calendar_palette varchar(16)');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE welper_profiles DROP COLUMN calendar_palette');
  }
}
