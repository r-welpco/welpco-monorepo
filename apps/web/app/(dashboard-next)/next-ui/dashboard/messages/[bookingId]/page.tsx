import { MessagesScreen } from "@/components/next/screens/messages/messages-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("conversation");

export default function NextMessagesBookingPage() {
  return <MessagesScreen />;
}
