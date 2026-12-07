import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** When the Welper first opened a request, so the customer knows it was seen. */
export class AddBookingWelperSeenAt20261206000002 implements MigrationInterface {
  name = 'AddBookingWelperSeenAt20261206000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('booking_requests');
    if (table && !table.findColumnByName('welper_seen_at')) {
      await queryRunner.addColumn(
        'booking_requests',
        new TableColumn({ name: 'welper_seen_at', type: 'timestamptz', isNullable: true }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('booking_requests');
    if (table?.findColumnByName('welper_seen_at')) {
      await queryRunner.dropColumn('booking_requests', 'welper_seen_at');
    }
  }
}
