// Built-ins only, so this also works before the first install.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const { volta, packageManager } = JSON.parse(readFileSync('package.json', 'utf8'));
const pnpmVersion = packageManager.split('@')[1];

function run(command, ...args) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 10000 });
  return result.status === 0 ? result.stdout.trim() : null;
}

function check(label, ok, advice, optional = false) {
  if (!ok && !optional) process.exitCode = 1;
  const status = ok ? 'OK' : optional ? 'WARN' : 'FAIL';
  console.log(`[${status}] ${label}${ok ? '' : ' — ' + advice}`);
}

const pnpm = run('pnpm', '--version');
check(`Node ${process.versions.node}`, process.versions.node === volta.node, `Use Node ${volta.node} from package.json.`);
check(`pnpm ${pnpm ?? 'unavailable'}`, pnpm === pnpmVersion, `Use pnpm ${pnpmVersion}.`);
const installed = ['turbo', 'eslint', 'lint-staged'].every(bin => existsSync('node_modules/.bin/' + bin));
check('Workspace tools', installed, 'Run pnpm install --frozen-lockfile.');
if (installed && pnpm) {
  check('Peer dependencies', run('pnpm', 'peers', 'check') !== null, 'Run pnpm peers check for details.');
}
const hooks = run('git', 'rev-parse', '--git-path', 'hooks');
check('Husky hooks', hooks === '.husky/_' && ['pre-commit', 'pre-push'].every(name => existsSync(hooks + '/' + name)),
  'Run pnpm run prepare in the repository root.');

console.log('\nOptional local services');
check('Docker Compose', run('docker', 'compose', 'version') !== null, 'Install the Docker Compose plugin.', true);
check('Docker engine', run('docker', 'info', '--format', '{{.ServerVersion}}') !== null, 'Start Docker for local services.', true);
for (const app of ['bff', 'web']) {
  const dir = 'apps/' + app;
  const configured = ['.env', '.env.local'].some(name => existsSync(dir + '/' + name));
  const advice = app === 'web' ? 'Web can use the local defaults.' : 'Copy apps/bff/.env.example for local development.';
  check(dir + ' environment file', configured, advice, true);
}
check('Local database target', run(process.execPath, 'scripts/local-db.mjs', 'check') !== null,
  'Review DB_HOST, DB_PORT and DB_DATABASE before local migrations or seeds.', true);
