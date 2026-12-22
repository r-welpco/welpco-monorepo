import { JobNewScreen } from "@/components/next/screens/marketplace/job-new-screen";
import { pageTitle } from "@/lib/i18n/page-title";

export const generateMetadata = pageTitle("newPost");

export default function NextNewJobPage() {
  return <JobNewScreen />;
}
