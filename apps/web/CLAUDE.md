@AGENTS.md

# Web app (`@welpco/web`)

Next.js App Router. The Next.js docs for the installed version are in `node_modules/next/dist/docs/`
(start at `index.md`); read the relevant page before writing Next.js code.

## Two dashboards

- **Classic:** `app/(dashboard)/`, `components/features/`, `components/layout/`, messages in `messages/{en,fr}.json`.
- **Redesigned ("v2"):** `app/(dashboard-next)/next-ui/`, `components/next/` (`screens/`, `ui/`, `shell/`),
  styles in `components/next/next.css` (`--nx-*` tokens, `nx-` classes), messages in `messages/next/`.
- `lib/ui-version.ts` decides which one renders. `proxy.ts` rewrites `/dashboard/...` to the internal
  `/next-ui/...` prefix, so the address bar shows `/dashboard/...` for both. `NEXT_PUBLIC_UI_V2` is
  `off`, `opt-in` or `on`; a route missing from `NEXT_UI_ROUTES` always renders classic.
- ESLint forbids imports between the two (`eslint.config.mjs`). `components/features`, `lib/hooks` and
  `lib/services` are shared: v2 may import them, they may not import v2. Put new work in v2. Do not break classic.

## Other areas

- `app/[locale]/(marketing)/` and `components/features/marketing/` — public site, ported from a
  design bundle. It uses inline styles and its own `tokens.css` on purpose; keep changes in that style.
- `app/[locale]/(auth)/` — sign-in and sign-up, shared by both dashboards.
- `app/api/` — route handlers. Everything else talks to the backend on port 3000.
- `app/w/[handle]` — public welper profile pages.

## Checks

```bash
pnpm --filter @welpco/web type-check
pnpm --filter @welpco/web lint
pnpm test:web:local        # from the repo root: Playwright on a throwaway database
```

- Playwright specs are in `e2e/`; the `next-ui` project covers v2. The whole suite passes; a
  failure is a regression.
- Unit tests are few: `lib/**/*.spec.ts` on `node:test` (`pnpm --filter @welpco/web test`). Shared
  logic is tested in `packages/domain`, `validation` and `api-client`.
- After editing `messages/{en,fr}.json`, run `pnpm i18n:sync-mobile` from the repo root.
- Design rules: `documentation/design.md`.
