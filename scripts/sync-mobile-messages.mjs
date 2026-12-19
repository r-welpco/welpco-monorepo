#!/usr/bin/env node
/**
 * Copies the message namespaces the mobile app shares with web from
 * `apps/web/messages/{en,fr}.json` (the single source of truth) into
 * `apps/mobile/src/i18n/messages/web/{en,fr}.json`.
 *
 *   node scripts/sync-mobile-messages.mjs           write the copies
 *   node scripts/sync-mobile-messages.mjs --check   fail if they are stale
 *
 * Mobile-only strings live in `apps/mobile/src/i18n/messages/mobile/`, never
 * in the generated files. Edit translations on the web side, then re-run.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIR = join(ROOT, "apps/web/messages");
const TARGET_DIR = join(ROOT, "apps/mobile/src/i18n/messages/web");
const LOCALES = ["en", "fr"];

/** Dot paths copied verbatim, keeping their nesting. Add namespaces here as screens need them. */
export const SHARED_NAMESPACES = [
  "auth.common",
  "auth.login",
  "auth.register.begin",
  "auth.register.chrome",
  "auth.register.finish",
  "auth.register.steps.selectRole",
  "auth.register.steps.identity",
  "auth.register.steps.welperBio",
  "auth.forgotPassword",
  "auth.verification",
  "validation.publicContentPolicy",
  // Phase 2: customer core (docs/mobile-phase-2-plan.md, D10).
  "auth.register.categoryNames",
  "publicSearch",
  "publicWelperProfile",
  "dashboard.customerSupport",
  "dashboard.share.views",
  "dashboard.share.handle",
  "dashboard.search",
  "dashboard.welperAvailabilityDisplay",
  "dashboard.bookingNew",
  "dashboard.questionField",
  "dashboard.promo",
  "dashboard.bookingReadiness",
  "dashboard.addPaymentMethod",
  "dashboard.emailVerification",
  "dashboard.bookings",
  "dashboard.bookingsDetail",
  "dashboard.paymentReceipt",
  "dashboard.disputes",
  "dashboard.profile.customer.form",
  "dashboard.settings",
  "dashboard.settingsForms.deleteBlockers",
  // Phase 3: welper core (docs/mobile-phase-3-plan.md).
  "dashboard.home",
  "dashboard.setup",
  "dashboard.customerPreview",
  "dashboard.nav.roleSwitch",
  "dashboard.profile.availabilitySchedule",
  "dashboard.profile.availabilityExceptions",
  "dashboard.profile.availability",
  "auth.register.steps.welperPayout",
  "auth.register.steps.welperAvailability",
];

/** Whole files copied as-is (service-question French copy keyed by English label). */
export const SHARED_FILES = ["service-question-copy.fr.json"];

function getPath(obj, path) {
  return path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), obj);
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let node = obj;
  for (const key of keys.slice(0, -1)) node = node[key] ??= {};
  node[keys.at(-1)] = value;
}

function leafKeys(value, prefix = "") {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k));
}

function build() {
  const problems = [];
  const outputs = {};
  const sources = Object.fromEntries(
    LOCALES.map((locale) => [locale, JSON.parse(readFileSync(join(SOURCE_DIR, `${locale}.json`), "utf8"))]),
  );

  for (const locale of LOCALES) {
    const out = {};
    for (const ns of SHARED_NAMESPACES) {
      const value = getPath(sources[locale], ns);
      if (value === undefined) problems.push(`${locale}: missing namespace "${ns}" in apps/web/messages`);
      else setPath(out, ns, value);
    }
    // Use the same role-specific booking labels as the redesigned dashboard.
    const bookings = JSON.parse(readFileSync(join(SOURCE_DIR, "next", `bookings.${locale}.json`), "utf8"));
    setPath(out, "dashboard.bookings.displayStatus", bookings.status);
    setPath(out, "dashboard.bookings.amount", bookings.amount);
    outputs[locale] = out;
  }

  // Every locale must carry the same keys, so a missing French string fails
  // here instead of showing a raw key in the app.
  const [base, ...others] = LOCALES;
  const baseKeys = new Set(leafKeys(outputs[base]));
  for (const locale of others) {
    const keys = new Set(leafKeys(outputs[locale]));
    for (const k of baseKeys) if (!keys.has(k)) problems.push(`${locale}: missing "${k}" (present in ${base})`);
    for (const k of keys) if (!baseKeys.has(k)) problems.push(`${base}: missing "${k}" (present in ${locale})`);
  }

  return { outputs, problems };
}

function serialize(obj) {
  return `${JSON.stringify(obj, null, 2)}\n`;
}

const check = process.argv.includes("--check");
const { outputs, problems } = build();

if (problems.length) {
  console.error("Mobile message sync failed:\n" + problems.map((p) => `  - ${p}`).join("\n"));
  process.exit(1);
}

let stale = 0;
for (const locale of LOCALES) {
  const file = join(TARGET_DIR, `${locale}.json`);
  const expected = serialize(outputs[locale]);
  const current = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (current === expected) continue;
  if (check) {
    console.error(`${relative(ROOT, file)} is out of date with apps/web/messages.`);
    stale += 1;
  } else {
    mkdirSync(TARGET_DIR, { recursive: true });
    writeFileSync(file, expected);
    console.log(`Wrote ${relative(ROOT, file)}`);
  }
}

for (const name of SHARED_FILES) {
  const source = join(SOURCE_DIR, name);
  const target = join(TARGET_DIR, name);
  const expected = readFileSync(source, "utf8");
  const current = existsSync(target) ? readFileSync(target, "utf8") : null;
  if (current === expected) continue;
  if (check) {
    console.error(`${relative(ROOT, target)} is out of date with apps/web/messages.`);
    stale += 1;
  } else {
    mkdirSync(TARGET_DIR, { recursive: true });
    writeFileSync(target, expected);
    console.log(`Wrote ${relative(ROOT, target)}`);
  }
}

if (stale) {
  console.error("Run `pnpm i18n:sync-mobile` and commit the result.");
  process.exit(1);
}
if (check) console.log("Mobile messages are in sync with web.");
