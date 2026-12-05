import { JobDetailScreen } from "@/components/next/screens/marketplace/job-detail-screen";

export default async function NextJobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <JobDetailScreen jobId={id} />;
}
