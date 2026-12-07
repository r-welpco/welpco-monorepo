import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** What the customer expects to pay, shown to Welpers. Informational: pricing still comes from the Welper's rate. */
export class AddJobPostingBudget20261206000001 implements MigrationInterface {
  name = 'AddJobPostingBudget20261206000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('job_postings');
    if (table && !table.findColumnByName('budget_cents')) {
      await queryRunner.addColumn(
        'job_postings',
        new TableColumn({ name: 'budget_cents', type: 'int', isNullable: true }),
      );
    }
    if (table && !table.findColumnByName('budget_unit')) {
      await queryRunner.addColumn(
        'job_postings',
        new TableColumn({ name: 'budget_unit', type: 'varchar', length: '16', isNullable: true }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('job_postings');
    if (table?.findColumnByName('budget_unit')) {
      await queryRunner.dropColumn('job_postings', 'budget_unit');
    }
    if (table?.findColumnByName('budget_cents')) {
      await queryRunner.dropColumn('job_postings', 'budget_cents');
    }
  }
}
