import { DisputeDetailScreen } from "@/components/next/screens/disputes/dispute-detail-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("report");

export default async function NextDisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DisputeDetailScreen disputeId={id} />;
}
