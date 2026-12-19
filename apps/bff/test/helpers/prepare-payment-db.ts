import { DataSource } from 'typeorm';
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
    // TypeORM's entity schema cannot express the unique index on the original visit date.
    await db.transaction(manager => new SeriesOccurrence20261219000004().up(manager.queryRunner!));
  } finally {
    await db.destroy();
  }
}

void prepare();
