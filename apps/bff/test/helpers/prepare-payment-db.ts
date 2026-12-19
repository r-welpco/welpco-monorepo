import { DataSource } from 'typeorm';
import { CalendarSubscriptions20261218000003 } from '../../src/domains/booking/migrations/20261218000003-CalendarSubscriptions';
import { CalendarLastRequest20261218000004 } from '../../src/domains/booking/migrations/20261218000004-CalendarLastRequest';
import { SeriesOccurrence20261219000004 } from '../../src/domains/booking/migrations/20261219000004-SeriesOccurrence';
import { allEntities } from '../../src/database/database.module';

// Only scripts/test-postgres.sh supplies this temporary Docker URL.
async function prepare() {
  const url = process.env.PROMO_TEST_DATABASE_URL ?? '';
  if (!/^postgresql:\/\/postgres:disposable@127\.0\.0\.1:\d+\/integration$/.test(url)) {
    throw new Error('Expected the disposable test database');
  }
  const db = await new DataSource({ type: 'postgres', url, entities: allEntities }).initialize();
  try {
    await db.synchronize();
    // The calendar feed table and the occurrence index live outside the entity schema.
    await db.transaction(async manager => {
      const runner = manager.queryRunner!;
      await new CalendarSubscriptions20261218000003().up(runner);
      await new CalendarLastRequest20261218000004().up(runner);
      await new SeriesOccurrence20261219000004().up(runner);
    });
  } finally {
    await db.destroy();
  }
}

void prepare();
