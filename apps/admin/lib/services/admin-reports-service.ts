import { apiClient } from "@/lib/api/client";

export const WELPER_DISTRIBUTION_SCOPES = [
  "discoverable",
  "active",
  "all",
] as const;

export type WelperDistributionScope = (typeof WELPER_DISTRIBUTION_SCOPES)[number];

export const WELPER_DISTRIBUTION_MAP_STYLES = [
  "light",
  "standard",
  "grayscale",
  "minimal",
] as const;

export type WelperDistributionMapStyle =
  (typeof WELPER_DISTRIBUTION_MAP_STYLES)[number];

export interface WelperDistributionQuery {
  scope?: WelperDistributionScope;
  status?: string;
  signupCompleted?: boolean;
  emailVerified?: boolean;
  backgroundCheckStatus?: string;
  serviceCategoryId?: string;
  serviceSubcategoryId?: string;
  provinceCode?: string;
  city?: string;
}

export interface WelperDistributionSummary {
  total: number;
  active: number;
  discoverable: number;
  signupIncomplete: number;
  pendingBackgroundCheck: number;
  missingCoordinates: number;
}

export interface WelperDistributionBucket {
  city: string;
  provinceCode: string;
  countryCode: string;
  welperCount: number;
  activeCount: number;
  discoverableCount: number;
  signupIncompleteCount: number;
  pendingBackgroundCheckCount: number;
  missingCoordinateCount: number;
  latitude: number | null;
  longitude: number | null;
  statusBreakdown: Record<string, number>;
}

export interface WelperDistributionReport {
  scope: WelperDistributionScope;
  filters: WelperDistributionQuery;
  summary: WelperDistributionSummary;
  buckets: WelperDistributionBucket[];
  generatedAt: string;
}

export async function getWelperDistributionReport(
  params?: WelperDistributionQuery,
): Promise<WelperDistributionReport> {
  return apiClient.get<WelperDistributionReport>(
    "/api/admin/reports/welper-distribution",
    {
      params: {
        scope: params?.scope,
        status: params?.status,
        signupCompleted: params?.signupCompleted,
        emailVerified: params?.emailVerified,
        backgroundCheckStatus: params?.backgroundCheckStatus,
        serviceCategoryId: params?.serviceCategoryId,
        serviceSubcategoryId: params?.serviceSubcategoryId,
        provinceCode: params?.provinceCode?.trim() || undefined,
        city: params?.city?.trim() || undefined,
      },
    },
  );
}

export const WEB_ANALYTICS_ENVIRONMENTS = [
  "production",
  "preview",
  "development",
  "all",
] as const;

export type WebAnalyticsEnvironment =
  (typeof WEB_ANALYTICS_ENVIRONMENTS)[number];

export interface WebAnalyticsQuery {
  since?: string;
  until?: string;
  environment?: WebAnalyticsEnvironment;
}

export interface WebAnalyticsMetricRow {
  label: string;
  pageviews: number;
  visitors: number;
}

export interface WebAnalyticsDailyRow {
  date: string;
  pageviews: number;
  visitors: number;
}

export interface WebAnalyticsReport {
  since: string;
  until: string;
  environment: WebAnalyticsEnvironment;
  summary: {
    pageviews: number;
    visitors: number;
  };
  daily: WebAnalyticsDailyRow[];
  topPages: WebAnalyticsMetricRow[];
  topReferrers: WebAnalyticsMetricRow[];
  countries: WebAnalyticsMetricRow[];
  devices: WebAnalyticsMetricRow[];
  generatedAt: string;
}

export async function getWebAnalyticsReport(
  params?: WebAnalyticsQuery,
): Promise<WebAnalyticsReport> {
  return apiClient.get<WebAnalyticsReport>(
    "/api/admin/reports/web-analytics",
    {
      params: {
        since: params?.since?.trim() || undefined,
        until: params?.until?.trim() || undefined,
        environment: params?.environment,
      },
    },
  );
}

export const RESEND_EMAIL_LAST_EVENTS = [
  "bounced",
  "canceled",
  "clicked",
  "complained",
  "delivered",
  "delivery_delayed",
  "failed",
  "opened",
  "queued",
  "scheduled",
  "sent",
  "suppressed",
] as const;

export type ResendEmailLastEvent = (typeof RESEND_EMAIL_LAST_EVENTS)[number];

export interface ResendEmailsQuery {
  limit?: number;
  after?: string;
  before?: string;
  to?: string;
  lastEvent?: ResendEmailLastEvent;
}

export interface ResendEmailListItem {
  id: string;
  from: string;
  to: string[];
  subject: string;
  createdAt: string;
  lastEvent: ResendEmailLastEvent;
  scheduledAt: string | null;
  cc: string[] | null;
  bcc: string[] | null;
  replyTo: string[] | null;
}

export interface ResendEmailDetail extends ResendEmailListItem {
  html: string | null;
  text: string | null;
  tags: Array<{ name: string; value: string }>;
}

export interface ResendEmailsReportStats {
  sampleSize: number;
  byLastEvent: Record<string, number>;
  deliveredOrOpened: number;
  bouncedOrFailed: number;
  opened: number;
  clicked: number;
}

export interface ResendEmailsReport {
  emails: ResendEmailListItem[];
  hasMore: boolean;
  nextCursor: string | null;
  prevCursor: string | null;
  filters: {
    to?: string;
    lastEvent?: ResendEmailLastEvent;
    limit: number;
  };
  stats: ResendEmailsReportStats;
  generatedAt: string;
}

export async function getResendEmailsReport(
  params?: ResendEmailsQuery,
): Promise<ResendEmailsReport> {
  return apiClient.get<ResendEmailsReport>("/api/admin/reports/emails", {
    params: {
      limit: params?.limit,
      after: params?.after?.trim() || undefined,
      before: params?.before?.trim() || undefined,
      to: params?.to?.trim() || undefined,
      lastEvent: params?.lastEvent,
    },
  });
}

export async function getResendEmailDetail(
  id: string,
): Promise<ResendEmailDetail> {
  return apiClient.get<ResendEmailDetail>(
    `/api/admin/reports/emails/${encodeURIComponent(id)}`,
  );
}

// ─── Operations reports (revenue, funnel, onboarding, reliability, supply/demand) ───

export const OPERATIONS_REPORTS = [
  {
    key: "revenue",
    title: "Revenue and tax summary",
    description:
      "Monthly customer spend, discounts, tax collected, commission, Stripe fees and refunds, from the payout ledger.",
  },
  {
    key: "booking-funnel",
    title: "Booking funnel and outcomes",
    description:
      "Requests through to paid jobs, with decline, cancellation and no-show counts and time to accept. By week, category or city.",
  },
  {
    key: "welper-onboarding",
    title: "Welper onboarding funnel",
    description:
      "How many new welpers reach each setup step, and the list of those not yet ready to take bookings.",
  },
  {
    key: "welper-reliability",
    title: "Welper reliability scorecard",
    description:
      "Per welper: acceptance, response time, cancellations, no-shows, disputes, rating and earnings.",
  },
  {
    key: "supply-demand",
    title: "Supply versus demand",
    description:
      "Booking requests and job postings against available welpers, by city and category, to show where to recruit.",
  },
] as const;

export type OperationsReportKey = (typeof OPERATIONS_REPORTS)[number]["key"];
export type ReportCell = string | number | boolean | null;

export interface ReportColumn {
  key: string;
  label: string;
  /** `money` values are cents. */
  format?: "text" | "int" | "money" | "percent" | "decimal";
}

export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  totals?: Record<string, number>;
  truncated?: boolean;
}

export interface OperationsReport {
  report: OperationsReportKey;
  title: string;
  from: string;
  to: string;
  generatedAt: string;
  notes: string[];
  tables: ReportTable[];
}

export async function getOperationsReport(
  report: OperationsReportKey,
  params?: { from?: string; to?: string; groupBy?: string },
): Promise<OperationsReport> {
  return apiClient.get<OperationsReport>(`/api/admin/reports/operations/${report}`, {
    params: { from: params?.from || undefined, to: params?.to || undefined, groupBy: params?.groupBy || undefined },
  });
}

/** Display text for one cell; `forFile` keeps numbers plain so a spreadsheet can sum them. */
export function formatReportCell(value: ReportCell | undefined, format: ReportColumn["format"], forFile = false): string {
  if (value == null || value === "") return forFile ? "" : "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "number") return String(value);
  switch (format) {
    case "money":
      return forFile
        ? (value / 100).toFixed(2)
        : (value / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
    case "percent":
      return forFile ? String(value) : `${value}%`;
    case "int":
      return forFile ? String(value) : value.toLocaleString("en-CA");
    default:
      return String(value);
  }
}
