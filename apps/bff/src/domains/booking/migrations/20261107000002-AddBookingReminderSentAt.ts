import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

/** Mobile Phase 4 (P-D4): the 1-hour job reminder is sent once per booking. */
export class AddBookingReminderSentAt20261107000002 implements MigrationInterface {
  name = 'AddBookingReminderSentAt20261107000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('booking_requests');
    if (table && !table.findColumnByName('reminder_sent_at')) {
      await queryRunner.addColumn(
        'booking_requests',
        new TableColumn({ name: 'reminder_sent_at', type: 'timestamptz', isNullable: true }),
      );
    }
    const refreshed = await queryRunner.getTable('booking_requests');
    if (refreshed && !refreshed.indices.some((index) => index.name === 'IDX_booking_requests_reminder_due')) {
      // The reminder cron scans accepted bookings that haven't been reminded.
      await queryRunner.createIndex(
        'booking_requests',
        new TableIndex({
          name: 'IDX_booking_requests_reminder_due',
          columnNames: ['scheduled_date'],
          where: "status = 'accepted' AND reminder_sent_at IS NULL",
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('booking_requests');
    if (table?.indices.some((index) => index.name === 'IDX_booking_requests_reminder_due')) {
      await queryRunner.dropIndex('booking_requests', 'IDX_booking_requests_reminder_due');
    }
    if (table?.findColumnByName('reminder_sent_at')) {
      await queryRunner.dropColumn('booking_requests', 'reminder_sent_at');
    }
  }
}
