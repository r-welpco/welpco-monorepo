import { AdminPageHeader } from "@/components/admin-page-header";
import { AdminErrorCallout } from "@/components/admin-callout";
import { listAdminPromos } from "@/lib/services/admin-promos-service";
import { PromoCodesClient } from "./promo-codes-client";

export const dynamic = "force-dynamic";
export default async function PromoCodesPage() {
  let promos: Awaited<ReturnType<typeof listAdminPromos>> = [];
  let error: string | null = null;
  try {
    promos = await listAdminPromos();
  } catch (err) {
    error = err instanceof Error ? err.message : "Failed to load promo codes";
  }
  return (
    <>
      <AdminPageHeader
        title="Promo codes"
        description="Manage customer discounts. Welpco funds the discount; Welper earnings and the original card hold stay intact."
      />
      {error && <AdminErrorCallout message={error} />}
      <PromoCodesClient promos={promos} />
    </>
  );
}
