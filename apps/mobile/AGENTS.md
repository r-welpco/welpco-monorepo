This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

This app lives in the Welpco pnpm monorepo (`apps/mobile`, package `@welpco/mobile`). Run commands from this folder; `pnpm dev:mobile` from the repo root starts Metro.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
pnpm lint                   # lint (repo ESLint config)
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `npx eas-cli@latest <command>`; substitute that for bare `eas` in docs examples. Build profiles (`development`, `staging`, `production`) set `APP_VARIANT`, which `app.config.ts` maps to the app name, bundle ID and URL scheme.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Welpco conventions

- All BFF calls go through `@welpco/api-client` (configured in `src/lib/api.ts`). Don't call `fetch` against the BFF directly; add or reuse a service in `packages/api-client/src/services/`.
- Tokens live only in `src/auth/token-store.ts` (SecureStore). Never log them or put them in state that gets persisted elsewhere.
- Roadmap and scope: `docs/mobile-app-plan.md` at the repo root.

## Testing auth locally

Signup, resend-verification and forgot-password need a Turnstile token (docs/mobile-phase-1-plan.md, D1). The app gets it from the web page `/embed/turnstile` in a WebView, so run the web app too:

- **Web:** start it with Cloudflare's always-pass test site key, e.g. the `web-turnstile-test` config in `.claude/launch.json` (`NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA`). `next.config.ts` allows this machine's LAN IPs as dev origins, so simulators and phones can load it.
- **BFF:** run it with the matching test secret, `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`, and against the local database. `apps/bff/.env.local` may point at a hosted database, so override `DB_HOST=localhost DB_PORT=5432 DB_USERNAME=welpco DB_PASSWORD=welpco_dev DB_DATABASE=welpco_dev DB_SSL=false`.
- **Email:** `docker compose up -d mailpit`; codes and reset links appear at http://localhost:8025.
- `pnpm test` runs Jest (`jest-expo`); `/dev/kit` is a development-only component gallery.
