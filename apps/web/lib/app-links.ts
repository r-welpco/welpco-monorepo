/**
 * Web URLs the Welpco mobile app opens itself (universal links / app links,
 * docs/mobile-phase-4-plan.md, P-D6/P-D7). Everything else stays in the
 * browser. Keep in sync with `apps/mobile/src/links/parse-app-link.ts`.
 *
 * The BFF writes French dashboard links with a `/fr` prefix (the proxy
 * redirects them), so both forms are listed.
 */
const LOCALE_PREFIXES = ["", "/fr"] as const;

interface AasaComponent {
  "/": string;
  "?"?: Record<string, string>;
  comment?: string;
}

export function appleAppLinkComponents(): AasaComponent[] {
  const components: AasaComponent[] = [];
  for (const prefix of LOCALE_PREFIXES) {
    components.push(
      { "/": `${prefix}/dashboard/bookings/*`, comment: "Booking (customer or welper side)" },
      { "/": `${prefix}/dashboard/messages`, comment: "Inbox" },
      { "/": `${prefix}/dashboard/messages/*`, comment: "Conversation" },
      { "/": `${prefix}/dashboard/profile`, "?": { tab: "payout" }, comment: "Payouts (Stripe Connect return)" },
      { "/": `${prefix}/dashboard/settings`, "?": { tab: "notifications" }, comment: "Notification settings" },
      { "/": `${prefix}/verification`, comment: "Verify email" },
    );
  }
  components.push({ "/": "/w/*", comment: "Shared welper profile" }, { "/": "/welper/*", comment: "Welper profile" });
  return components;
}

export interface AppLinkConfig {
  appleAppIds: string[];
  androidPackage: string | null;
  androidCertFingerprints: string[];
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * `APPLE_TEAM_ID` + `MOBILE_IOS_BUNDLE_IDS` (comma separated, default the
 * production bundle), `MOBILE_ANDROID_PACKAGE`, `MOBILE_ANDROID_CERT_SHA256`
 * (comma separated SHA-256 fingerprints). Unset means the files return 404.
 */
export function appLinkConfig(env: Record<string, string | undefined> = process.env): AppLinkConfig {
  const teamId = env.APPLE_TEAM_ID?.trim();
  const bundleIds = list(env.MOBILE_IOS_BUNDLE_IDS);
  return {
    appleAppIds: teamId ? (bundleIds.length ? bundleIds : ["com.welpco.app"]).map((id) => `${teamId}.${id}`) : [],
    androidPackage: env.MOBILE_ANDROID_PACKAGE?.trim() || null,
    androidCertFingerprints: list(env.MOBILE_ANDROID_CERT_SHA256),
  };
}

export function appleAppSiteAssociation(config: AppLinkConfig) {
  if (config.appleAppIds.length === 0) return null;
  return {
    applinks: {
      details: [{ appIDs: config.appleAppIds, components: appleAppLinkComponents() }],
    },
  };
}

export function androidAssetLinks(config: AppLinkConfig) {
  if (!config.androidPackage || config.androidCertFingerprints.length === 0) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: config.androidPackage,
        sha256_cert_fingerprints: config.androidCertFingerprints,
      },
    },
  ];
}
