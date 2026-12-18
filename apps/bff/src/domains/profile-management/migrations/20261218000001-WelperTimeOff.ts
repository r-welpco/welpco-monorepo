import { MigrationInterface, QueryRunner } from 'typeorm';

export class WelperTimeOff20261218000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Keep the original slot reference for rollback. A missing owner aborts the migration.
    await runner.query(`
      ALTER TABLE availability_exceptions ADD COLUMN welper_id uuid;
      UPDATE availability_exceptions e SET welper_id = c.welper_id
        FROM availability_calendars c WHERE c.id = e.calendar_id;
      ALTER TABLE availability_exceptions
        ALTER COLUMN welper_id SET NOT NULL,
        ALTER COLUMN calendar_id DROP NOT NULL;
      CREATE INDEX availability_exceptions_owner_date ON availability_exceptions (welper_id, date);
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    // Fail safely if time off exists for a Welper without a weekly slot.
    await runner.query(`
      UPDATE availability_exceptions e SET calendar_id = (
        SELECT c.id FROM availability_calendars c WHERE c.welper_id = e.welper_id
        ORDER BY c.id LIMIT 1
      ) WHERE NOT EXISTS (
        SELECT 1 FROM availability_calendars c WHERE c.id = e.calendar_id AND c.welper_id = e.welper_id
      );
      ALTER TABLE availability_exceptions ALTER COLUMN calendar_id SET NOT NULL, DROP COLUMN welper_id;
    `);
  }
}
