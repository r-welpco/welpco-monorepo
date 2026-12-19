import { BACKGROUND_CHECK_STATUSES } from "./services/admin-users-service";

export type ListKind = "users" | "bookings";
export type SearchParams = Record<string, string | string[] | undefined>;
export type Filters = Record<string, string>;
type Field = {
  key: string;
  label: string;
  options?: Record<string, string>;
  type?: "date" | "text";
  placeholder?: string;
};
type View = { label: string; params: Filters };
type Config = {
  key: string;
  placeholder: string;
  fields: Field[];
  views: View[];
  sort: Record<string, string>;
};

export const PAGE_SIZE = 25;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export function isBookingReference(value: string) {
  return uuid.test(value) || /^[\da-f]{8}$/i.test(value);
}

const named = (values: readonly string[]) => Object.fromEntries(values.map((value) => [value, value]));
const created = { "createdAt:desc": "Newest first", "createdAt:asc": "Oldest first" };

export const lists: Record<ListKind, Config> = {
  users: {
    key: "search",
    placeholder: "Name, email, phone, @handle or ID",
    fields: [
      { key: "accountType", label: "Account type", options: named(["Customer", "Welper", "Admin"]) },
      { key: "status", label: "Status", options: named(["Pending", "Active", "Suspended", "Deactivated"]) },
      { key: "emailVerified", label: "Email", options: { true: "Verified", false: "Unverified" } },
      { key: "signupCompleted", label: "Signup", options: { true: "Complete", false: "Incomplete" } },
      { key: "discoverable", label: "Job visibility", options: { true: "Ready for jobs", false: "Not discoverable" } },
      { key: "backgroundCheckStatus", label: "Background check", options: named(BACKGROUND_CHECK_STATUSES) },
      { key: "provinceCode", label: "Province", placeholder: "ON" },
      { key: "city", label: "City", placeholder: "Toronto" },
    ],
    views: [
      { label: "All users", params: {} },
      { label: "Ready for jobs", params: { accountType: "Welper", discoverable: "true" } },
      { label: "Failed checks", params: { accountType: "Welper", backgroundCheckStatus: "Failed" } },
      { label: "Pending", params: { accountType: "Welper", status: "Pending" } },
      { label: "Incomplete signup", params: { accountType: "Welper", signupCompleted: "false" } },
      { label: "Not discoverable", params: { accountType: "Welper", discoverable: "false" } },
      { label: "Checks in progress", params: { accountType: "Welper", backgroundCheckStatus: "In Progress" } },
      { label: "Expired checks", params: { accountType: "Welper", backgroundCheckStatus: "Expired" } },
    ],
    sort: {
      ...created, "email:asc": "Email A–Z", "email:desc": "Email Z–A",
      "status:asc": "Status A–Z", "status:desc": "Status Z–A",
      "signupSteps:asc": "Fewest steps done", "signupSteps:desc": "Most steps done",
      "lastLoginAt:desc": "Recent sign-in", "lastLoginAt:asc": "Oldest sign-in",
    },
  },
  bookings: {
    key: "reference",
    placeholder: "Full ID or first 8",
    fields: [
      { key: "status", label: "Status", options: {
        pending: "Pending", accepted: "Accepted", in_progress: "In progress", completed: "Completed",
        payment_released: "Payment released", declined: "Declined", cancelled: "Cancelled",
        disputed: "Disputed", no_show: "No show",
      } },
      { key: "paymentIssue", label: "Payment", options: { true: "Payment issues" } },
      { key: "dateFrom", label: "Scheduled from", type: "date" },
      { key: "dateTo", label: "Scheduled to", type: "date" },
      { key: "customerId", label: "Customer ID", placeholder: "Full customer ID" },
      { key: "welperId", label: "Welper ID", placeholder: "Full welper ID" },
    ],
    views: [
      { label: "All bookings", params: {} },
      { label: "Payment issues", params: { paymentIssue: "true" } },
      { label: "Disputed", params: { status: "disputed" } },
      { label: "In progress", params: { status: "in_progress" } },
      { label: "Pending", params: { status: "pending" } },
      { label: "Payment released", params: { status: "payment_released" } },
      { label: "No show", params: { status: "no_show" } },
      { label: "Cancelled", params: { status: "cancelled" } },
    ],
    sort: {
      ...created, "scheduledDate:asc": "Earliest scheduled", "scheduledDate:desc": "Latest scheduled",
      "updatedAt:desc": "Recently updated", "updatedAt:asc": "Oldest update",
    },
  },
};

export function readList(kind: ListKind, input: SearchParams) {
  const config = lists[kind];
  const value = (key: string) => typeof input[key] === "string" ? input[key].trim() : "";
  const filters: Filters = {};
  for (const { key, options } of config.fields) {
    const raw = value(key);
    if (raw && (!options || Object.hasOwn(options, raw))) {
      filters[key] = key === "provinceCode" ? raw.toUpperCase() : raw;
    }
  }
  if (value(config.key)) filters[config.key] = value(config.key);
  const sortBy = value("sortBy") || "createdAt";
  const sortDir = value("sortDir") === "asc" ? "asc" : "desc";
  const sort = Object.hasOwn(config.sort, sortBy + ":" + sortDir)
    ? { sortBy, sortDir } : { sortBy: "createdAt", sortDir: "desc" };
  const position = Number(value(kind === "users" ? "offset" : "page"));
  const start = Number.isSafeInteger(position) && position > 0 ? position : 0;
  const offset = kind === "users" ? start : Math.max(0, start - 1) * PAGE_SIZE;
  return { filters, sort, offset };
}

export type ListState = ReturnType<typeof readList>;

export function listHref(kind: ListKind, filters: Filters, sort: Filters, offset = 0) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value?.trim()) query.set(key, value.trim());
  }
  if (sort.sortBy !== "createdAt" || sort.sortDir !== "desc") {
    query.set("sortBy", sort.sortBy);
    query.set("sortDir", sort.sortDir);
  }
  if (offset > 0) {
    if (kind === "users") query.set("offset", String(offset));
    else query.set("page", String(1 + Math.floor(offset / PAGE_SIZE)));
  }
  return "/" + kind + (query.size ? "?" + query : "");
}

export function invalidBookingFilter(filters: Filters) {
  if (filters.reference && !isBookingReference(filters.reference)) {
    return "Enter a full booking ID or its first eight hexadecimal characters.";
  }
  if (filters.customerId && !uuid.test(filters.customerId)) return "Enter a full customer ID.";
  if (filters.welperId && !uuid.test(filters.welperId)) return "Enter a full welper ID.";
  for (const value of [filters.dateFrom, filters.dateTo]) {
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      return "Enter a valid scheduled date.";
    }
  }
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    return "Choose an end date on or after the start date.";
  }
  if (filters.paymentIssue && filters.status && filters.status !== "accepted") {
    return "Payment issues apply to accepted bookings. Choose Accepted or any status.";
  }
}
