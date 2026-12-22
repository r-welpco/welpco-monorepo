import { SettingsScreen } from "@/components/next/screens/settings/settings-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("settings");

export default function NextSettingsPage() {
  return <SettingsScreen />;
}
