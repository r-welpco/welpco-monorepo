import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  buildWelperMetadata,
  fetchPublicWelperProfileByHandle,
} from "../../welper/_shared/profile-data";
import WelperProfilePageClient from "../../welper/[id]/welper-profile-client";

// Resolve only public handles. Let the error boundary handle temporary API failures.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const profile = await fetchPublicWelperProfileByHandle(handle).catch(() => null);
  return buildWelperMetadata(profile, { canonicalPath: `/w/${handle}` });
}

export default async function WelperHandlePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const profile = await fetchPublicWelperProfileByHandle(handle);
  if (!profile) notFound();
  return <WelperProfilePageClient welperId={profile.welperId} />;
}
