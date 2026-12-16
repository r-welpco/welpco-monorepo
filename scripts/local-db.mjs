// Runs before pnpm install during setup, so use only Node built-ins.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

function readEnv(file) {
  try {
    return parseEnv(readFileSync(new URL('../apps/bff/' + file, import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

const command = process.argv[2];
if (!['check', 'migration:run', 'seed', 'seed:e2e-fixtures'].includes(command)) {
  throw new Error('Unknown local database command');
}

// Match the CLI's precedence. Never forward a host or credentials from a file.
const target = { ...readEnv('.env.local'), ...readEnv('.env'), ...process.env };
const database = target.DB_DATABASE ?? 'welpco_dev';
// scripts/test-local.sh explicitly supplies the throwaway name to Playwright.
const scratch = command.startsWith('seed') && /^welpco_regress_\d+$/.test(process.env.DB_DATABASE ?? '');
if (!['localhost', '127.0.0.1'].includes(target.DB_HOST ?? 'localhost') ||
    (target.DB_PORT ?? '5432') !== '5432' ||
    (database !== 'welpco_dev' && !scratch)) {
  console.error('Refusing non-local DB_HOST, DB_PORT or DB_DATABASE. Check the shell and apps/bff/.env files. See documentation/development.md.');
  process.exit(1);
}

if (command !== 'check') {
  const result = spawnSync('pnpm', ['--filter', '@welpco/bff', command], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DB_HOST: '127.0.0.1', DB_PORT: '5432', DB_DATABASE: database,
      DB_USERNAME: 'welpco', DB_PASSWORD: 'welpco_dev', DB_SSL: 'false', PGSSLMODE: 'disable',
    },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
