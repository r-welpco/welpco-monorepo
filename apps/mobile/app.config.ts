import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * One app, three installable variants so dev/staging/prod builds can sit
 * side by side on a device. APP_VARIANT is set per EAS build profile
 * (eas.json); local `expo start` defaults to development.
 */
type AppVariant = "development" | "staging" | "production";

const VARIANT: AppVariant =
  process.env.APP_VARIANT === "production" || process.env.APP_VARIANT === "staging"
    ? process.env.APP_VARIANT
    : "development";

const BASE_ID = "com.welpco.app";

const VARIANTS: Record<AppVariant, { name: string; id: string; scheme: string }> = {
  development: { name: "Welpco Dev", id: `${BASE_ID}.dev`, scheme: "welpco-dev" },
  staging: { name: "Welpco Staging", id: `${BASE_ID}.staging`, scheme: "welpco-staging" },
  production: { name: "Welpco", id: BASE_ID, scheme: "welpco" },
};

const variant = VARIANTS[VARIANT];

/**
 * A staging or production build with no API address would quietly fall back to
 * `http://localhost` and fail on every phone. Stop the build instead.
 */
function requireHttpsUrl(name: "EXPO_PUBLIC_API_URL" | "EXPO_PUBLIC_WEB_URL"): void {
  if (VARIANT === "development") return;
  const value = process.env[name];
  let secure = false;
  try {
    secure = new URL(value ?? "").protocol === "https:";
  } catch {
    secure = false;
  }
  if (!secure) {
    throw new Error(
      `${name} must be an https URL for ${VARIANT} builds (got ${value ? `"${value}"` : "nothing"}). ` +
        "Set it in the EAS environment for this build profile.",
    );
  }
}
requireHttpsUrl("EXPO_PUBLIC_API_URL");
requireHttpsUrl("EXPO_PUBLIC_WEB_URL");

// Sentry's config plugin uploads source maps at build time and needs an org +
// project. Until the Sentry project exists, leave it out; the SDK itself stays
// inert unless EXPO_PUBLIC_SENTRY_DSN is set (see src/lib/sentry.ts).
const sentryPlugin: ExpoConfig["plugins"] =
  process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? [
        [
          "@sentry/react-native",
          { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT },
        ],
      ]
    : [];

/**
 * Universal links / app links (docs/mobile-phase-4-plan.md, P-D7): the web
 * host the app claims, from EXPO_PUBLIC_WEB_URL when it's https. The web app
 * serves the matching association files. Only dev and store builds can claim
 * a domain; Expo Go ignores this.
 */
function appLinkHost(): string | null {
  try {
    const url = new URL(process.env.EXPO_PUBLIC_WEB_URL ?? "");
    return url.protocol === "https:" ? url.host : null;
  } catch {
    return null;
  }
}
const LINK_HOST = appLinkHost();

/** Android can't match query strings, so payouts and settings links stay iOS-only. */
const ANDROID_LINK_PREFIXES = [
  "/dashboard/bookings",
  "/fr/dashboard/bookings",
  "/dashboard/messages",
  "/fr/dashboard/messages",
  "/verification",
  "/fr/verification",
  "/w/",
  "/welper/",
];

/** Push tokens need the EAS project id (set once the EAS project exists). */
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant.name,
  slug: "welpco",
  platforms: ["ios", "android"],
  scheme: variant.scheme,
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: variant.id,
    supportsTablet: false,
    infoPlist: {
      // Lets iOS show the localized permission strings from `locales`.
      CFBundleAllowMixedLocalizations: true,
    },
    ...(LINK_HOST ? { associatedDomains: [`applinks:${LINK_HOST}`] } : {}),
  },
  android: {
    package: variant.id,
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    ...(LINK_HOST
      ? {
          intentFilters: [
            {
              action: "VIEW",
              autoVerify: true,
              data: ANDROID_LINK_PREFIXES.map((pathPrefix) => ({ scheme: "https", host: LINK_HOST, pathPrefix })),
              category: ["BROWSABLE", "DEFAULT"],
            },
          ],
        }
      : {}),
  },
  // iOS permission prompts in the device language (EN/FR). Android uses the
  // plugin defaults below.
  locales: {
    en: "./locales/en.json",
    fr: "./locales/fr.json",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-image",
    // Card entry and bank authentication (docs/mobile-phase-2-plan.md, D1).
    // Apple Pay / Google Pay stay off until a merchant ID exists.
    ["@stripe/stripe-react-native", { enableGooglePay: false }],
    [
      "expo-image-picker",
      {
        photosPermission:
          "Welpco uses your photos so you can attach pictures when you report a problem with a booking or finish a job.",
        cameraPermission:
          "Welpco uses the camera so you can attach photos when you report a problem with a booking or finish a job.",
        microphonePermission: false,
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Welpco uses your location to find Welpers who serve your area. It isn't shared with Welpers.",
      },
    ],
    // Push (docs/mobile-phase-4-plan.md, P-D1).
    ["expo-notifications", { color: "#46a758" }],
    ...(sentryPlugin ?? []),
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    appVariant: VARIANT,
    ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
  },
});
