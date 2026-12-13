import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddPendingEmailToUserAccounts20261213000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('user_accounts');
    if (!table?.findColumnByName('pending_email')) {
      await queryRunner.addColumn(
        'user_accounts',
        new TableColumn({
          name: 'pending_email',
          type: 'varchar',
          isNullable: true,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('user_accounts');
    if (table?.findColumnByName('pending_email')) {
      await queryRunner.dropColumn('user_accounts', 'pending_email');
    }
  }
}
