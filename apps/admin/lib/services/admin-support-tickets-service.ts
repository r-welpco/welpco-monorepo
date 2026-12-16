import { apiClient } from "@/lib/api/client";

export const statuses = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" } as const;
export const priorities = { high: "High", medium: "Medium", low: "Low" } as const;
export const categories = { user_report: "User report", account: "Account", billing: "Billing", other: "Other" } as const;

export interface SupportTicketItem {
  id: string;
  revision: number;
  subject: string;
  category: keyof typeof categories;
  description?: string;
  priority: keyof typeof priorities;
  status: keyof typeof statuses;
  createdAt: string;
  updatedAt: string;
  userId: string;
  requesterEmail?: string;
  assignedToUserId: string | null;
  assigneeEmail?: string;
  reportedUserId: string | null;
  reportedEmail?: string;
  bookingId: string | null;
}

export interface SupportTicketDetail extends SupportTicketItem {
  internalNote: string | null;
  agents: { id: string; email: string }[];
  replies: { id: string; body: string; authorUserId: string; createdAt: string }[];
}

export type TicketFields = Pick<SupportTicketDetail, "status" | "priority" | "assignedToUserId" | "internalNote">;
export type TicketFilters = Partial<Record<"status" | "priority" | "owner" | "category" | "search" | "userId" | "bookingId", string>>;
const endpoint = "/api/admin/support-tickets";

export function listAdminSupportTickets(params: TicketFilters & { page: number; limit: number }, signal?: AbortSignal) {
  return apiClient.get<{ data: SupportTicketItem[]; total: number; totalPages: number }>(endpoint, { signal, params: { ...params } });
}

const path = (id: string) => endpoint + "/" + encodeURIComponent(id);

export function getAdminSupportTicket(id: string) {
  return apiClient.get<SupportTicketDetail>(path(id));
}

export function patchAdminSupportTicket(id: string, expectedRevision: number, changes: Partial<TicketFields>) {
  return apiClient.patch<SupportTicketDetail>(path(id), { ...changes, expectedRevision });
}

export function sendTicketReply(id: string, expectedRevision: number, body: string) {
  return apiClient.post<SupportTicketDetail>(path(id) + "/replies", { expectedRevision, body });
}
