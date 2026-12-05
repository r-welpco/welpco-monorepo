import { BookingDetailScreen } from "@/components/next/screens/booking-detail/booking-detail-screen";

export default async function NextBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BookingDetailScreen bookingId={id} />;
}
