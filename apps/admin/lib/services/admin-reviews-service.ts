import { apiClient } from "@/lib/api/client";

export interface AdminReview {
  id: string;
  bookingId: string;
  reviewerId: string;
  revieweeId: string;
  reviewerType: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  reviewer: AdminReviewParty;
  reviewee: AdminReviewParty;
}

export interface AdminReviewParty {
  id: string;
  name: string | null;
  email: string | null;
}

export interface AdminReviewsResponse {
  items: AdminReview[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export async function listAdminReviews(params?: {
  page?: number;
  limit?: number;
  revieweeId?: string;
  reviewerType?: string;
  minRating?: number;
  maxRating?: number;
  search?: string;
}): Promise<AdminReviewsResponse> {
  return apiClient.get<AdminReviewsResponse>("/api/admin/reviews", { params: { ...params } });
}

export async function deleteAdminReview(id: string, reason: string): Promise<void> {
  await apiClient.delete(`/api/admin/reviews/${encodeURIComponent(id)}`, { params: { reason } });
}
