import { DisputeDetailScreen } from "@/components/next/screens/disputes/dispute-detail-screen";

export default async function NextDisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DisputeDetailScreen disputeId={id} />;
}
