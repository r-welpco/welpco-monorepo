import { ESLint } from 'eslint';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(await readFile(new URL('./design-lint-baseline.json', import.meta.url), 'utf8'));
// ESLint 10 picks the config nearest each file; the design rules live in the
// root config, so name it explicitly.
const eslint = new ESLint({ cwd: root, overrideConfigFile: path.join(root, 'eslint.config.js') });
const results = await eslint.lintFiles([
  'packages/ui/src', 'apps/web', 'apps/admin', 'apps/design-system/stories',
]);
// `--update` rewrites the baseline to today's counts. The check then only
// fails when a file gains findings, so the total can only go down.
const update = process.argv.includes('--update');
const next = {};
let failures = 0;
let warnings = 0;
for (const result of results) {
  const file = path.relative(root, result.filePath).split(path.sep).join('/');
  const counts = {};
  for (const message of result.messages) {
    if (message.severity === 2) {
      console.error(`${file}:${message.line}: ${message.message}`);
      failures++;
    }
    if (message.ruleId?.startsWith('@welpco/design/')) {
      counts[message.ruleId] = (counts[message.ruleId] ?? 0) + 1;
      warnings++;
    }
  }
  if (Object.keys(counts).length) next[file] = counts;
  for (const [rule, count] of Object.entries(counts)) {
    if (update) continue;
    const allowance = baseline[file]?.[rule] ?? 0;
    if (count > allowance) {
      console.error(`${file}: ${rule}: ${count} violations exceeds baseline ${allowance}`);
      failures++;
    }
  }
}
if (update && !failures) {
  const sorted = Object.fromEntries(Object.keys(next).sort().map((file) => [file, next[file]]));
  await writeFile(new URL('./design-lint-baseline.json', import.meta.url), `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`Design lint baseline updated: ${warnings} findings in ${Object.keys(sorted).length} files.`);
}
console.log(`Design lint: ${warnings} findings; ${failures} errors or baseline increases.`);
process.exitCode = failures ? 1 : 0;
