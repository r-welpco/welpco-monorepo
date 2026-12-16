import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'welpco-db-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'apps/bff'), { recursive: true });
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL('local-db.mjs', import.meta.url), join(root, 'scripts/local-db.mjs'));
  writeFileSync(join(root, 'apps/bff/.env.local'), 'DB_HOST=preview.invalid\nDB_PASSWORD=private\n');
  writeFileSync(join(root, 'pnpm'), '#!/bin/sh\necho "$3 $DB_HOST $DB_PORT $DB_DATABASE $DB_USERNAME $DB_PASSWORD $DB_SSL"\n', { mode: 0o755 });
  return (command, env = {}) => spawnSync(process.execPath, ['scripts/local-db.mjs', command], {
    cwd: root, encoding: 'utf8', env: { PATH: root, ...env },
  });
}

test('setup, migrations and seeds refuse conflicting targets before invoking pnpm', t => {
  const run = fixture(t);
  for (const cmd of ['check', 'migration:run', 'seed', 'seed:e2e-fixtures']) {
    for (const env of [{}, { DB_HOST: 'localhost', DB_PORT: '5433' }, { DB_HOST: 'localhost', DB_DATABASE: 'preview' }]) {
      const result = run(cmd, env);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Refusing non-local/);
      assert.equal(result.stdout, '');
    }
  }
});

test('local overrides pin credentials and preserve only explicit scratch seeds', t => {
  const run = fixture(t);
  const env = { DB_HOST: 'localhost', DB_PASSWORD: 'private', DB_SSL: 'true' };
  assert.equal(run('migration:run', env).stdout.trim(), 'migration:run 127.0.0.1 5432 welpco_dev welpco welpco_dev false');
  env.DB_DATABASE = 'welpco_regress_123';
  assert.equal(run('migration:run', env).status, 1);
  for (const cmd of ['seed', 'seed:e2e-fixtures']) {
    assert.equal(run(cmd, env).stdout.trim(), cmd + ' 127.0.0.1 5432 welpco_regress_123 welpco welpco_dev false');
  }
});
