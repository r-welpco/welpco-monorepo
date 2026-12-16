import { apiClient } from "@/lib/api/client";

export interface AdminPromo {
  id: string;
  code: string;
  percentage: number;
  usageType: "once_per_customer" | "reusable";
  active: boolean;
  expiresAt: string | null;
  revision: string;
  status: "active" | "inactive" | "expired";
  reservedCount: number;
  redeemedCount: number;
}
export type PromoSettings = Pick<
  AdminPromo,
  "percentage" | "usageType" | "active" | "expiresAt"
>;
export function listAdminPromos() {
  return apiClient.get<AdminPromo[]>("/api/admin/promo-codes");
}
export function createAdminPromo(code: string, settings: PromoSettings) {
  return apiClient.post<AdminPromo>("/api/admin/promo-codes", {
    code,
    ...settings,
  });
}
export function updateAdminPromo(id: string, settings: PromoSettings, expectedRevision: string) {
  return apiClient.patch<AdminPromo>(
    `/api/admin/promo-codes/${encodeURIComponent(id)}`,
    { ...settings, expectedRevision },
  );
}
