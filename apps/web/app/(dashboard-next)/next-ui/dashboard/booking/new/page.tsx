import { requireRole } from "@/lib/auth/server-auth";
import { BookingNewScreen } from "@/components/next/screens/booking-new/booking-new-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("newBooking");

export default async function NextNewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{
    welperId?: string;
    offeringId?: string;
    searchRef?: string;
    typeId?: string;
    jobId?: string;
    applicationId?: string;
  }>;
}) {
  await requireRole("customer");
  const params = await searchParams;
  return (
    <BookingNewScreen
      key={[params.searchRef, params.offeringId, params.typeId].join(":")}
      typeId={params.typeId}
      searchRef={params.searchRef}
      welperId={params.welperId}
      offeringId={params.offeringId}
      jobId={params.jobId}
      applicationId={params.applicationId}
    />
  );
}
