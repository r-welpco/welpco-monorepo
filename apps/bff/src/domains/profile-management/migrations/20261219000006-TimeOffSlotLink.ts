import { MigrationInterface, QueryRunner } from 'typeorm';

export class TimeOffSlotLink20261219000006 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Time off belongs to the Welper since WelperTimeOff. Older rows still point at a weekly
    // slot, and on databases that have the foreign key, removing that slot fails. Drop the
    // key under whatever name it has; the column stays for the WelperTimeOff rollback.
    await runner.query(`
      DO $$
      DECLARE key record;
      BEGIN
        FOR key IN
          SELECT c.conname FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
          WHERE c.conrelid = 'availability_exceptions'::regclass
            AND c.contype = 'f' AND a.attname = 'calendar_id'
        LOOP
          EXECUTE format('ALTER TABLE availability_exceptions DROP CONSTRAINT %I', key.conname);
        END LOOP;
      END $$;
    `);
  }

  async down(): Promise<void> {
    // Nothing to restore: rows may now point at slots that no longer exist.
  }
}
