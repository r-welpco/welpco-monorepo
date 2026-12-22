import { NotificationsScreen } from "@/components/next/screens/notifications/notifications-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("notifications");

export default function NextNotificationsPage() {
  return <NotificationsScreen />;
}
