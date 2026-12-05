import { requireRole } from "@/lib/auth/server-auth";
import { BookingNewScreen } from "@/components/next/screens/booking-new/booking-new-screen";

export default async function NextNewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{
    welperId?: string;
    offeringId?: string;
    jobId?: string;
    applicationId?: string;
  }>;
}) {
  await requireRole("customer");
  const params = await searchParams;
  return (
    <BookingNewScreen
      welperId={params.welperId}
      offeringId={params.offeringId}
      jobId={params.jobId}
      applicationId={params.applicationId}
    />
  );
}
