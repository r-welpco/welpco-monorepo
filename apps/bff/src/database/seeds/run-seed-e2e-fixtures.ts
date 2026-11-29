import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { join } from 'path';
import { basePostgresDataSourceOptions } from '../db-cli-options';
import { allEntities } from '../database.module';
import { isProductionLikeSeed } from './seed-flags';
import { seedE2eFixtures } from './seed-e2e-fixtures';

config({ path: join(__dirname, '../../../.env') });
config({ path: join(__dirname, '../../../.env.local') });

const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres', 'host.docker.internal']);

/**
 * Test data belongs only in a database on this machine. A hosted database
 * (staging or production) is refused whatever it is called.
 */
function assertLocalDatabase(): void {
  const host = (process.env.DB_HOST ?? 'localhost').trim().toLowerCase();
  if (isProductionLikeSeed() || !LOCAL_DB_HOSTS.has(host)) {
    console.error(`❌ Refusing e2e fixture seed: database host "${host}" is not a local database.`);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  assertLocalDatabase();

  const dataSource = new DataSource(
    basePostgresDataSourceOptions({
      entities: allEntities,
      synchronize: false,
      logging: false,
    }),
  );

  try {
    await dataSource.initialize();
    const { bookingId } = await seedE2eFixtures(dataSource);
    console.log(`✅ E2E fixtures ready (in-progress booking ${bookingId})`);
    await dataSource.destroy();
    process.exit(0);
  } catch (error) {
    console.error('❌ E2E fixture seed failed:', error);
    process.exit(1);
  }
}

main();
