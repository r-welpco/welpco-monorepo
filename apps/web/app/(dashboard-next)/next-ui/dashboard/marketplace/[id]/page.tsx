import { JobDetailScreen } from "@/components/next/screens/marketplace/job-detail-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("post");

export default async function NextJobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <JobDetailScreen jobId={id} />;
}
