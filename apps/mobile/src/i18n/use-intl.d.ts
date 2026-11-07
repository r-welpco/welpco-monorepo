import type { Messages } from "./index";

// Type-checked message keys for useTranslations() (use-intl augmentation).
declare module "use-intl" {
  interface AppConfig {
    Messages: Messages;
    Locale: "en" | "fr";
  }
}
