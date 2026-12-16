# Monorepo and developer tooling audit

15 December 2026 · commit `938692ff` · 5 apps and 11 shared packages

**Keep pnpm and Turborepo. Fix local startup and cache correctness before spending time on major upgrades.** The existing tools support the workflows this repository needs. The highest-impact problems are in how the commands are wired together.

Scope covers workspace structure, local setup, task execution, framework tooling, dependency management and CI. Application behavior, UI, business logic and production architecture are outside scope. All changes below are recommendations.

## Follow-up verification

The findings below describe the original revision. The [developer guide](development.md) now
covers the updated commands. Root dev scripts use Turbo watch with one compiler per dependency.
Setup and local migration and seed commands enforce local targets. The root TypeScript file
now invalidates all 44 task hashes. Direct BFF builds retain a fallback for deployment callers.

Local verification passed with a frozen install, 44 uncached Turbo tasks, the database guard
tests, all seven PostgreSQL tests across repeated isolated runs, 503 Storybook tests, 120 browser
matrix checks and ten consumer checks. Web and admin responded before and after shared-package
edits. The pretty-log command served both web and backend health checks successfully.

Hosted CI, full application E2E and deployment were outside this verification.

## NestJS builder benchmark

**Keep webpack for now.** Rspack with the existing TypeScript loader saved a median 0.22 s
per build and 0.25 s per watched edit. The default compiler failed on this repository.
The small local improvement does not justify changing the deployment bundle yet.

| Local measurement | webpack 5.113.0 | Rspack 2.3.7 with ts-loader |
| --- | ---: | ---: |
| Three clean builds, seconds | 5.76, 4.29, 4.16 | 4.12, 4.04, 4.07 |
| Median build | 4.29 s | 4.07 s |
| CommonJS bundle | 2,517,962 bytes | 2,502,687 bytes |
| Built server to healthy, one run | 1.15 s | 0.76 s |
| Watch startup to healthy, one run | 5.51 s | 5.00 s |
| Three watched edits to healthy, seconds | 2.27, 2.16, 2.12 | 1.91, 1.85, 2.32 |

Measured 15 December 2026 on macOS with Node 26.15.0 and Nest CLI 12.0.15. In an
isolated copy, install `@rspack/core@2.3.7` in the BFF and prebuild its workspace dependencies.
Run `pnpm exec nest build --builder webpack` and `pnpm exec nest build --builder rspack`
from `apps/bff`, alternating the order and moving dist aside before each build. The trial
used this temporary `rspack.config.js` to share the [external dependency rules](../apps/bff/webpack.config.js)
and match webpack's source map and transpilation settings.

```js
const bundle = require('./webpack.config.js');
module.exports = (options) => bundle({
  ...options,
  devtool: false,
  module: {
    rules: [{
      test: /\.tsx?$/,
      exclude: /node_modules/,
      loader: 'ts-loader',
      options: { transpileOnly: true, configFile: 'tsconfig.build.json' },
    }],
  },
});
```

Both builders rejected a deliberate TypeScript error through the checker. Both emitted
399 parameter metadata markers and the same 29 external module names, including Resend
and Twilio. Neither bundle required a workspace package at runtime. For watch timings,
start Nest with `--builder <name> --watch`, change a comment in the temporary entry file,
and wait for a new server process and HTTP 200 from `/api/health` against disposable Postgres.

The default Rspack SWC loader reported 186 missing-export errors for `CurrentUserData` and
`ServiceArea` in decorator metadata. Forcing SWC CommonJS compiled but failed on startup
because `UserAccount` was accessed before initialization. No application source was changed.

## Workspace tooling follow-up

- Storybook and both add-ons moved to 11.0.5 with the React Vite framework. The browser
  suite includes a blocking accessibility check, verified with a temporary unnamed button.
- ESLint 10.17.0 and typescript-eslint 8.76.0 share the workspace parser. A strict TypeScript
  7.0.2 trial failed peer checks for typescript-eslint, ts-jest, Nest Swagger and Nest schematics.
  Keep TypeScript 6.0.3 until those ranges support 7.
- Turbo's boundary check found an undeclared parser in the design lint tests and one story
  importing another package's source by relative path. Both now use declared dependencies.
- Keep the existing local and Actions caches. A shared remote cache would require a provider,
  access controls and an artifact retention policy. Measure CI cache misses and transfer
  times before adding another service.

## Original findings

### 1. Both primary dev commands fail before startup

[Root scripts](../package.json) select web or admin, BFF and UI. All three run [persistent dev tasks](../turbo.json) with exactly three concurrency slots. In an isolated checkout, both `pnpm run dev` and `pnpm run dev:admin` exited 1 with Turbo 2.11.14. A dry run alone missed this.

> You have 3 persistent tasks but `turbo` is configured for concurrency of 3. Set `--concurrency` to at least 4 or configure `"concurrency"` in `turbo.json`

Set both flags to `--concurrency=4` or higher. Four cleared scheduler validation in a disposable probe. As a temporary workaround, run the expanded command from the root, substituting `@welpco/admin` for `@welpco/web` when needed.

```sh
pnpm exec turbo run dev --filter=@welpco/web --filter=@welpco/bff --filter=@welpco/ui --concurrency=4
```

Verify each command separately against local services with no existing package outputs. Confirm the BFF and Next.js server respond and that editing UI source triggers a refresh. Add a bounded startup check so a green build cannot hide broken dev scripts.

### 2. Local setup can migrate a different database than the one it checks

[Setup](../scripts/setup-dev.sh#L20) waits for Docker Postgres, preserves an existing BFF environment file, then runs migrations and seeds. The [migration runner](../apps/bff/src/database/run-migrations.ts#L44) loads both environment files and [resolves the connection](../apps/bff/src/database/db-cli-options.ts#L74) from the effective process environment. The [seed guard](../apps/bff/src/database/seeds/run-seed.ts#L57) runs separately, after migrations. The [README](../README.md#L26) promises local-only execution, while the [preview workflow](development.md) explicitly supports hosted settings in the same file.

Give local setup and local DB commands one shared wrapper that pins the Compose host, port, database, credentials and SSL mode for child processes. Reject conflicting targets before any write. Keep the preview command separate. Test with a fake remote hostname and a stub migration executable, asserting zero invocations. No remote connection is needed.

Rename the root `setup` script to `setup:local` to avoid pnpm's built-in command. Standardize on `docker compose` across scripts and docs, check it up front and bound the readiness loop with a timeout and logs. Docker classifies the [standalone command as legacy](https://docs.docker.com/compose/install/standalone/).

### 3. Shared TypeScript changes can leave CI green on stale results

Ten workspace configs extend [the root tsconfig](../tsconfig.json). It is absent from the global file inputs of the [Turbo configuration](../turbo.json). In an isolated Git snapshot, changing only that file changed **0 of 44** executable task hashes across build, lint, test and type-check. Adding the following top-level setting and repeating the comparison changed **44 of 44**. The [CI workflow](../.github/workflows/ci.yml) restores prior Turbo results, so this also matters across commits.

```json
{ "globalDependencies": ["tsconfig.json"] }
```

Start with that one line. It invalidates unrelated tasks too, including mobile. If measured cost warrants it, narrow the scope with root-relative inputs on consuming tasks. Repeat the comparison using `pnpm exec turbo run build lint test type-check --dry=json` and compare hashes by task ID. See [Turbo global dependencies](https://turborepo.dev/docs/reference/configuration#globaldependencies).

### 4. A cached test pass can stand in for a skipped PostgreSQL suite

[Turbo test settings](../turbo.json) pass through `PROMO_TEST_DATABASE_URL` without hashing it. Two BFF suites select run or skip based on its presence. Toggling a dummy value in a dry run left the BFF test hash identical. With the variable unset, Jest reported **2 suites and 7 tests skipped**. The root check also inherits this variable if a developer already exported it.

Make the default unit command explicitly exclude the PostgreSQL suites. Add a dedicated `test:postgres` task with `cache: false`, require a disposable database and run it separately in CI. Reuse the [scratch database workflow](../scripts/scratch-db.sh) where possible. Verify both suites run twice consecutively and fail clearly without a target. Hashing a URL alone cannot capture database state. See [Turbo environment handling](https://turborepo.dev/docs/crafting-your-repository/using-environment-variables).

## Improve the day-to-day workflow next

| Priority | Evidence | Recommended change and acceptance test |
| --- | --- | --- |
| High | [BFF prebuild](../apps/bff/package.json#L12) requests database, email and SMS builds that Turbo already schedules through `^build`. [Local E2E](../scripts/test-local.sh#L69) calls the package directly. | Switch direct callers to a filtered Turbo build, including any external deployment commands, before removing prebuild. Check a cold build logs each compiler once and a BFF-only rebuild reuses all three dependencies. |
| High | The dev graph builds email, database and SMS once. Their entry points target dist. Only UI has a compiler watcher. `dev:pretty` bypasses the graph and the UI watcher. | Route pretty logs through the same graph. Pilot [turbo watch](https://turborepo.dev/docs/reference/watch) for compiled dependencies. Restart only consumers that miss changes. Verify an edit to each package reaches its consumer without restarting the full stack. Avoid two writers to UI dist. |
| Medium | [CI](../.github/workflows/ci.yml) runs one database-free gate. Storybook uses `build-storybook` and `test:a11y`, outside the default task names. Browser E2E is local. | Add a separate job for UI, Storybook, consumer and shared config changes. Install Chromium with Linux dependencies, then run [the existing design-system check](../scripts/check-design-system.mjs). Run a small browser smoke suite on PRs and broader E2E on a schedule. Keep the fast gate independent. |
| Medium | [Pre-push](../.husky/pre-push) selects the entire graph. Warm caches mask that cost. ESLint succeeded with 90 warnings across web 51, BFF 28, UI 7 and admin 4. | Measure cold and warm push times. Offer a changed-package command using `--affected` with an explicit comparison base and sufficient Git history. Keep full CI for shared configuration changes. Ratchet warnings per workspace from current counts, then lower limits as warnings are fixed. |
| Medium | [Renovate](../renovate.json) disables every update in mobile and UI-native. Next.js, its ESLint config and tsx are repeated in both Next apps. | Exclude only SDK-managed dependencies or schedule an Expo maintenance PR. Use the [pnpm catalog](https://pnpm.io/catalogs) for shared Next tooling and Playwright versions. Keep mobile React aligned with Expo. Verify frozen install, Expo compatibility and single React resolution per app. |

## Framework and release decisions

Versions are installed values and a point-in-time `pnpm -r outdated --format json` registry comparison. The 58 report entries include repeated dependencies and SDK-managed versions. They do not represent 58 independent upgrades.

| Area | Observed | Decision |
| --- | --- | --- |
| Workspace | Node 26.15.0, pnpm 12.29.0, Turbo 2.11.14 | Local tools match root pins. Keep the frozen lockfile, workspace protocol, build allowlist and CI cache. Validate cache inputs before adding remote caching. |
| Next.js | Web and admin 16.5.1, React 19.3.1 | Keep explicit Turbopack roots and `next typegen && tsc --noEmit`. Both builds conditionally skip type checks, so keep the independent gate mandatory. Use the installed [next analyze](https://nextjs.org/docs/app/api-reference/cli/next) on demand. Web already enables React Compiler. Evaluate admin separately with a measured build comparison. |
| NestJS | Core 12.6.3, CLI 12.0.15, Jest 30.5.2 | Preserve the [custom webpack packaging](../apps/bff/webpack.config.js) for serverless deployment. If watch startup remains slow after fixing duplicate work, benchmark a development-only [SWC builder with type checking](https://docs.nestjs.com/recipes/swc). Verify decorator metadata and workspace resolution before adoption. |
| Expo | SDK 58.1.3, React Native 0.88.2, React 19.3.0 | Expo's compatibility check passed. Ignore the generic 0.89.0 suggestion until SDK support is verified. Add Expo's check to mobile CI and run Doctor on SDK upgrades. Different React patches across separate apps alone do not prove duplication inside an app. See [Expo monorepos](https://docs.expo.dev/guides/monorepos/). |
| Storybook | 10.6.10 → 11.0.5, Vite 8.4.2 → 8.4.3, Vitest 5.1.2 | Establish the browser job first. Then upgrade Storybook, React Vite framework, a11y and Vitest addons together in an isolated PR using the [upgrade workflow](https://storybook.js.org/docs/releases/upgrading). Require static build, accessibility and consumer checks. |
| TypeScript | 6.0.3 → 7.0.2 | Keep the Renovate ceiling. Installed ts-jest 29.4.15 requires TypeScript below 7 and typescript-eslint parser 8.75.0 requires below 6.1. ts-node's peer range alone does not establish compatibility. Revisit after peer support lands and test CLI scripts, Jest transforms, lint and generated Next types. |
| Lint and maintenance | ESLint 10.16.0 → 10.17.0, typescript-eslint 8.75.0 → 8.76.0, Knip 6.55.0 → 6.56.0 | Use the existing weekly updates. Check warning counts and Knip output before merging. Keep Node test, Jest and Vitest where framework integrations justify them. Standardize root commands and reporting first. |

## Verification record

- Forced Turbo lint and type-check passed all 32 tasks including prerequisites. Turbo cache reads were bypassed. ESLint and TypeScript retained their own incremental caches.
- Forced unit run passed all 13 tasks including prerequisites with placeholder DB settings and no integration URL. Mobile passed 373 tests. BFF passed 1,074 with the seven skips described above.
- Design lint reported 1,184 existing findings with zero errors or baseline increases. Mobile message sync, Knip files-only and Expo dependency checks passed.
- Startup validation and hash experiments ran in a temporary copy. No service startup with the proposed fix, production builds, migrations, seeds, live database tests, browser suites or deployment checks were performed. CI and Renovate assessments cover checked-in configuration only.
