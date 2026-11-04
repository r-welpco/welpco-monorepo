import { apiClient } from "@/lib/api/client";

export interface BookingPromo {
  id: string;
  code: string;
  percentage: number;
  revision: string;
  usageType: "once_per_customer" | "reusable";
}
export interface PromoPreview extends BookingPromo {
  estimated: {
    originalSubtotalCents: number;
    discountCents: number;
    subtotalCents: number;
  } | null;
}
export function validatePromo(
  code: string,
  offeringId: string,
  durationMinutes?: number,
) {
  return apiClient.post<PromoPreview>("/api/promotions/validate", {
    code,
    offeringId,
    durationMinutes,
  });
}
