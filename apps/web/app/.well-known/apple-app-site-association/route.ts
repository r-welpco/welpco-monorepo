import { appLinkConfig, appleAppSiteAssociation } from "@/lib/app-links";

/** iOS universal links. Served as JSON without an extension, no redirect. */
export const dynamic = "force-dynamic";

export function GET() {
  const body = appleAppSiteAssociation(appLinkConfig());
  if (!body) return new Response("Not found", { status: 404 });
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
