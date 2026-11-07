import { androidAssetLinks, appLinkConfig } from "@/lib/app-links";

/** Android app links verification. */
export const dynamic = "force-dynamic";

export function GET() {
  const body = androidAssetLinks(appLinkConfig());
  if (!body) return new Response("Not found", { status: 404 });
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
