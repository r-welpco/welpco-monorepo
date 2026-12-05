import { Suspense } from "react";
import { requireOnboardingComplete } from "@/lib/auth/server-auth";
import { SearchScreen } from "@/components/next/screens/search/search-screen";
import SearchLoading from "./loading";

export default async function NextDashboardSearchPage() {
  await requireOnboardingComplete();
  return (
    <Suspense fallback={<SearchLoading />}>
      <SearchScreen />
    </Suspense>
  );
}
