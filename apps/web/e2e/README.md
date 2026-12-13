# Web end-to-end tests

Playwright specs for the web app. Setup, the throwaway database and the optional
`apps/web/.env.test.local` variables are described in
[documentation/development.md](../../../documentation/development.md#tests).

```bash
pnpm test:web:local                              # from the repo root: whole suite
pnpm test:web:local --project=next-ui            # redesigned dashboard only
pnpm test:web:local e2e/auth                     # one folder or file
pnpm --filter @welpco/web test:e2e:install       # install the browser, once
```

- Projects (`playwright.config.ts`): `chromium` runs the classic dashboard specs, `next-ui` runs
  `e2e/next-ui/`.
- One folder per area. Shared helpers: `helpers/test-helpers.ts` (classic), `next-ui/helpers.ts` (v2).
- `global-setup.ts` seeds the test accounts and one in-progress booking; it only warns if seeding fails.
- Known failures on a clean checkout: both tests in `disputes/dispute-create.spec.ts`, and
  `next-ui/recurring.spec.ts` in a full run (it passes alone).

### Discovery screenshot checks

The discovery spec uses fixed search and profile data. It checks page and card overflow at 320, 768 and 1440 pixels. To also compare six Chromium screenshots on macOS, run from the repository root

```bash
WELPCO_VISUAL=1 pnpm test:web:local e2e/next-ui/discovery.spec.ts -g "discovery layout"
```

The reference images cover French dark mode on a phone, English light mode on a tablet and French light mode on desktop. Playwright includes the host platform in each filename. Review visual diffs before regenerating references with `--update-snapshots=changed`.
