import * as Sentry from "@sentry/react-native";
import { APP_VARIANT } from "./config";

/**
 * Crash and error reporting. Inert until EXPO_PUBLIC_SENTRY_DSN is set (per
 * EAS build profile once the Sentry project exists).
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: APP_VARIANT,
    // Don't send events from local development.
    enabled: !__DEV__,
  });
}
