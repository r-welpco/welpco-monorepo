import { BookingDetailScreen } from "@/components/next/screens/booking-detail/booking-detail-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("booking");

export default async function NextBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BookingDetailScreen bookingId={id} />;
}
