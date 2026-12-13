import { useLocalSearchParams } from "expo-router";
import { DisputeAnswerScreen } from "@/features/dispute/dispute-answer-screen";

/** Give your side of the problem report on this booking (modal). */
export default function AnswerReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DisputeAnswerScreen bookingId={id ?? ""} />;
}
