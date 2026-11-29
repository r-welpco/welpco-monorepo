/**
 * Hermes ships without Intl.PluralRules, which use-intl needs for ICU plural
 * messages (e.g. "{count, plural, one {# Welper found} other {…}}"). Without
 * it every plural string falls back to its key. The `polyfill` entry points
 * only patch what's missing, so this is a no-op on engines that have them.
 * Order matters: getCanonicalLocales → Locale → PluralRules (+ locale data).
 */
import "@formatjs/intl-getcanonicallocales/polyfill.js";
import "@formatjs/intl-locale/polyfill.js";
import "@formatjs/intl-pluralrules/polyfill.js";
import "@formatjs/intl-pluralrules/locale-data/en.js";
import "@formatjs/intl-pluralrules/locale-data/fr.js";
