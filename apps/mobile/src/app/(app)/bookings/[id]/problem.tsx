import { useLocalSearchParams, useRouter } from "expo-router";
import { ProblemReportScreen } from "@/features/dispute/problem-report-screen";

/** The problem report on this booking: what was reported, the files, and the answer. */
export default function ProblemReportRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const bookingId = id ?? "";
  return (
    <ProblemReportScreen
      bookingId={bookingId}
      onAnswer={() => router.push({ pathname: "/bookings/[id]/answer", params: { id: bookingId } })}
    />
  );
}
