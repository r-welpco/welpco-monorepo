import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

/** Mobile Phase 4 (P-D2, P-D3): push devices and the push preference. */
export class CreatePushDevicesAndPushPreference20261107000001 implements MigrationInterface {
  name = 'CreatePushDevicesAndPushPreference20261107000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('push_devices'))) {
      await queryRunner.createTable(
        new Table({
          name: 'push_devices',
          columns: [
            { name: 'id', type: 'uuid', isPrimary: true, generationStrategy: 'uuid', default: 'uuid_generate_v4()' },
            { name: 'created_at', type: 'timestamptz', default: 'CURRENT_TIMESTAMP' },
            { name: 'updated_at', type: 'timestamptz', default: 'CURRENT_TIMESTAMP' },
            { name: 'user_id', type: 'uuid' },
            { name: 'token', type: 'varchar', length: '255' },
            { name: 'platform', type: 'varchar', length: '16' },
            { name: 'locale', type: 'varchar', length: '8', isNullable: true },
            { name: 'app_version', type: 'varchar', length: '32', isNullable: true },
            { name: 'last_seen_at', type: 'timestamptz', default: 'CURRENT_TIMESTAMP' },
          ],
        }),
        true,
      );
      await queryRunner.createIndex(
        'push_devices',
        new TableIndex({ name: 'UQ_push_devices_token', columnNames: ['token'], isUnique: true }),
      );
      await queryRunner.createIndex(
        'push_devices',
        new TableIndex({ name: 'IDX_push_devices_user', columnNames: ['user_id'] }),
      );
      await queryRunner.createForeignKey(
        'push_devices',
        new TableForeignKey({
          name: 'FK_push_devices_user',
          columnNames: ['user_id'],
          referencedTableName: 'user_accounts',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE',
        }),
      );
    }

    const prefs = await queryRunner.getTable('notification_preferences');
    if (prefs && !prefs.findColumnByName('push_enabled')) {
      await queryRunner.addColumn(
        'notification_preferences',
        new TableColumn({ name: 'push_enabled', type: 'boolean', default: true, isNullable: false }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const prefs = await queryRunner.getTable('notification_preferences');
    if (prefs?.findColumnByName('push_enabled')) {
      await queryRunner.dropColumn('notification_preferences', 'push_enabled');
    }
    if (await queryRunner.hasTable('push_devices')) {
      await queryRunner.dropTable('push_devices', true, true, true);
    }
  }
}
