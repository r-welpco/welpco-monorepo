import { BookingsScreen } from "@/components/next/screens/bookings/bookings-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("bookings", "jobs");

export default function NextBookingsPage() {
  return <BookingsScreen />;
}
