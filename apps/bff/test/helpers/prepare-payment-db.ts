import { DataSource } from 'typeorm';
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
  } finally {
    await db.destroy();
  }
}

void prepare();
