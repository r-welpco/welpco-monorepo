// Creates an empty backend migration file with the name the runner expects.
//
//   pnpm db:migration:create <domain> <Name>
//   pnpm db:migration:create dispute AddDisputeDeadline
//
// Writes apps/bff/src/domains/<domain>/migrations/<YYYYMMDDHHMMSS>-<Name>.ts.
// It only writes that one file: it does not touch the database or other migrations.
import { existsSync, globSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const domainsDir = path.join(root, 'apps/bff/src/domains');
const domains = readdirSync(domainsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const [domain, name] = process.argv.slice(2);
if (!domain || !name) fail('usage: pnpm db:migration:create <domain> <Name>');
if (!domains.includes(domain)) fail(`Unknown domain "${domain}". Domains: ${domains.join(', ')}`);
if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) fail(`"${name}" must be PascalCase letters and digits, for example AddDisputeDeadline.`);

const now = new Date();
const pad = (value) => String(value).padStart(2, '0');
const timestamp =
  `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
  `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

// The runner applies files in timestamp order, so a new one must sort last.
const existing = globSync('apps/bff/src/**/migrations/*-*.ts', { cwd: root }).map((file) => path.basename(file));
const latest = existing.map((file) => file.split('-')[0]).filter((key) => /^\d{14}$/.test(key)).sort().at(-1);
if (latest && latest >= timestamp) {
  fail(`A migration dated ${latest} already exists, at or after now (${timestamp}). Create the file by hand with a later timestamp.`);
}
if (existing.some((file) => file.endsWith(`-${name}.ts`))) fail(`A migration named ${name} already exists.`);

const dir = path.join(domainsDir, domain, 'migrations');
const file = path.join(dir, `${timestamp}-${name}.ts`);
if (existsSync(file)) fail(`${path.relative(root, file)} already exists.`);
mkdirSync(dir, { recursive: true });
writeFileSync(
  file,
  `import { MigrationInterface, QueryRunner } from 'typeorm';

export class ${name}${timestamp} implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(\`
    \`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(\`
    \`);
  }
}
`,
);

console.log(`✓ ${path.relative(root, file)}`);
console.log('  Write up and down, update the entity, then run: pnpm db:migrate (local database only)');
