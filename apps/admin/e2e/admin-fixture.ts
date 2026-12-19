import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { SupportTicketDetail } from "../lib/services/admin-support-tickets-service";
import type { DisputeStatusApi } from "../lib/services/dispute-service";

export const admin = { id: "a003f741-ff1b-4c74-8a2c-7f1674fcfd10", email: "admin@example.test", accountType: "Admin", status: "Active", emailVerified: true };
export const bookingId = "84febdaa-a1a2-43f7-93c2-fa07489c1010";
const now = "2026-12-15T15:00:00Z";
const people = [
  ...Array.from({ length: 25 }, (_, i) => ({
    ...admin, id: "100000" + String(i).padStart(2, "0") + admin.id.slice(8),
    ...(i === 1 && { displayName: "Félix Li", handle: "li-home" }),
    email: "a" + i + (i === 0 ? "x".repeat(55) : "") + "@example.test",
    accountType: "Welper", backgroundCheckStatus: i === 0 ? "Failed" : "Passed",
    createdAt: now, discoverable: i !== 0,
  })),
  { ...admin, createdAt: now, backgroundCheckStatus: null, discoverable: null },
];
const bookings = [
  { id: bookingId, status: "disputed", paymentAuthorizationStatus: "authorized", scheduledDate: "2026-12-20" },
  { id: "db50a6bc" + bookingId.slice(8), status: "accepted", paymentAuthorizationStatus: "failed", scheduledDate: "2026-12-21" },
].map((item) => ({ ...item, customerId: people[0].id, welperId: people[1].id, totalPrice: 95,
  scheduledStartTime: "10:00", scheduledEndTime: "12:00", timezoneName: "America/Toronto", createdAt: now, updatedAt: now }));
const display = { customerFirstName: "Sam", welperDisplayName: "Alex", offeringLabel: "Home cleaning" };
export const failedId = bookings[1].id;
export const customerId = "0a06170e" + admin.id.slice(8);
export const welperId = people[1].id;
export const jobId = "b237cc91" + admin.id.slice(8);
const job = {
  id: jobId, title: "Move-out cleaning", description: "Clean the kitchen and two bedrooms before the new tenants arrive.",
  customerId, customerDisplayName: "Sam Rivera", bookingId: failedId, status: "converted_to_booking",
  scheduledDate: "2026-12-21", scheduledStartTime: "10:00", scheduledEndTime: "12:00", durationMinutes: 120,
  publishedAt: now, locationCity: "Toronto", locationRegion: "ON", categoryLabel: "Cleaning", budgetCents: 11000,
  applicationCount: 1, applications: [{ id: "application", welperId, status: "accepted", offeringId: jobId, createdAt: now,
    hourlyRateSnapshot: 47.5, welperVerified: true, welperDisplayName: "Alex Chen", proposalMessage: "I can bring my own supplies." }],
};
const cases = Array.from({ length: 25 }, (_, i) => ({
  id: "case-" + i, subject: "Booking issue " + i, status: "open", bookingId: "booking-" + i,
  bookingStatus: "disputed", category: "Service", filerId: customerId, filerType: "customer",
  ...(i === 24 && {
    subject: "Missing item " + "x".repeat(110), description: "x".repeat(300),
    customer: { userId: customerId, firstName: "Taylor", role: "customer", email: "x".repeat(60) + "@example.test" },
    response: { message: "y".repeat(250), respondedAt: now },
  }),
  createdAt: now, updatedAt: now, capturedPayment: { totalCents: 10500, currency: "CAD" },
}));
export const dashboard = {
  supportTickets: { open: 3, inProgress: 1, closed: 1 },
  generatedAt: now, disputes: { open: 2, escalated: 1, inReview: 1,
    oldestFiledAt: { open: "2026-12-13T12:00:00Z", escalated: "2026-12-15T11:30:00Z" } },
  bookings: { createdLast24h: 2, currentlyDisputed: 1 },
  payments: { capturedCentsLast7d: 10500, currency: "CAD" },
  paymentOperations: { awaitingRefunds: 1, authorizationFailures: 1, transferRecoveries: 1, taxFailures: 1, payoutExceptions: 1 },
  users: { totalUsers: 10, customers: 5, welpers: 5, welpersPending: 1, welpersSignupIncomplete: 1,
    welpersDiscoverable: 1, welpersBgFailed: 1, welpersBgInProgress: 1, activeUsers: 5,
    suspendedUsers: 1, pendingUsers: 3, deactivatedUsers: 1 },
  welpersPerCategory: [],
};

export const state: { status: DisputeStatusApi; removed?: string; pages: number; failUsers?: boolean } = {
  status: "open", pages: 2,
};

export const finance = { status: "review", key: "review-1", unavailable: false, caseClosed: false };
const recoveryTask = {
  id: "reversal", bookingId, stripeTransferId: "tr_sample", stripeDashboardUrl: "https://example.test/transfer",
  createdAt: now, status: "partial", requiredReversalCents: 6000, recoveredCents: 2500, outstandingCents: 3500,
};
const serviceCase = {
  ...cases[2], bookingId, filerId: customerId, subject: "Part of the kitchen was left unfinished",
  description: "The oven and pantry were part of the move-out clean. I paid for both, but the pantry shelves were still dusty.",
  customer: { userId: customerId, firstName: "Sam", lastName: "Rivera", email: "sam@example.test", role: "customer" },
  welper: { userId: welperId, firstName: "Alex", lastName: "Chen", email: "alex@example.test", role: "welper" },
  evidence: [{ type: "file", key: "shelves.png", signedUrl: "https://example.test/shelves.png" }],
  response: { message: "I cleaned the oven. The pantry was locked when I arrived. I offered to come back the next morning.",
    respondedAt: "2026-12-15T16:00:00Z", evidence: [{ type: "message", messageId: "booking-chat-3" }] },
  updatedAt: "2026-12-15T16:00:00Z",
};
function payout(status: string, id: string, payoutDate: string) {
  const review = status === "review";
  const welpers = ["alex", "maya", "devon"].slice(0, review ? 3 : 2).map((name, i) => {
    const amount = [12600, 8400, 6500][i];
    const paid = status === "completed" || (status === "partial" && !i);
    const failed = status === "failed" || (status === "partial" && !!i);
    return {
      welperId: people[i + 1].id, welperName: name, welperEmail: name + "@example.test", connectReady: i !== 2,
      blockedReason: i === 2 ? "Stripe onboarding incomplete" : undefined, stripeConnectAccountId: "acct_" + name,
      bookingCount: 1, welperNetCents: amount, platformGrossCents: 1800, stripeFeeCents: 400, platformNetCents: 1400,
      customerCapturedCents: amount + 1800, lines: [{
        ledgerId: name, bookingId, customerId, paymentReleasedAt: "2026-12-10T15:00:00Z", customerSubtotalCents: amount + 1800,
        customerTotalCents: amount + 1800, customerTaxCents: 0, welperGrossCents: amount, welperNetCents: amount,
        welperRefundCents: 0, platformGrossCents: 1800, stripeFeeCents: 400, platformNetCents: 1400,
        status: paid ? "transferred" : failed ? "failed" : "scheduled", stripeTransferId: paid ? "tr_" + name : null,
      }],
    };
  });
  return {
    id, payoutDate, status, welpers, transferredCents: status === "completed" ? 21000 : status === "partial" ? 12600 : 0, reviewKey: finance.key, readyCents: 21000, blockedCents: review ? 6500 : 0,
    bookingCount: welpers.length, welperCount: welpers.length, totalWelperNetCents: review ? 27500 : 21000,
    totalPlatformGrossCents: welpers.length * 1800, totalStripeFeeCents: welpers.length * 400,
    totalPlatformNetCents: welpers.length * 1400, totalCustomerCapturedCents: review ? 32900 : 24600,
    approvedAt: review ? null : now, approvedBy: review ? null : admin.id,
    executionSummary: review ? null : {
      transfers: welpers.filter(w => w.lines[0].status !== "scheduled").map(w => ({
        welperId: w.welperId, amountCents: w.welperNetCents, transferId: w.lines[0].stripeTransferId,
        error: w.lines[0].status === "failed" ? "Insufficient balance" : undefined,
      })),
      leftOut: [{ welperId: people[3].id, amountCents: 6500, reason: "payouts_not_enabled" }],
    },
  };
}

export const ticketId = "820fa910" + admin.id.slice(8);
function makeTickets(): SupportTicketDetail[] {
  const base: SupportTicketDetail = {
    id: ticketId, subject: "Asked to pay outside the app", category: "user_report", status: "open", priority: "high",
    description: "After I booked a cleaning, I got a message asking me to pay by transfer instead.\n\nI haven’t sent anything. Can I keep the booking and pay through the app?",
    userId: customerId, requesterEmail: "sam.rivera@example.test", reportedUserId: welperId, reportedEmail: people[1].email,
    bookingId: failedId, assignedToUserId: null, internalNote: "Check the booking history before following up.",
    revision: 1, replies: [], agents: [admin, { id: "f923da24" + admin.id.slice(8), email: "jules@example.test" }],
    createdAt: now, updatedAt: now,
  };
  const other = { ...base, userId: people[2].id, reportedUserId: null, reportedEmail: undefined, bookingId: null, internalNote: null };
  return [base,
    { ...other, id: "354cef12" + admin.id.slice(8), category: "billing", priority: "medium", status: "in_progress",
      subject: "Two pending charges for one visit", description: "There are two pending payments on my card. Could you check this for me?",
      requesterEmail: "mina@example.test", assignedToUserId: admin.id, assigneeEmail: admin.email,
      replies: [{ id: "reply1", authorUserId: admin.id, createdAt: now, body: "Thanks for flagging this, Mina. I’m checking both payment records and will follow up here today." }] },
    { ...other, id: "65caaf74" + admin.id.slice(8), category: "account", priority: "medium", subject: "Unable to change my phone number",
      description: "I no longer have the old number.", requesterEmail: "carmen@example.test" },
    { ...other, id: "309a1d4c" + admin.id.slice(8), category: "other", priority: "low", subject: "Where do I find my receipts?",
      description: "I need a copy for last month.", requesterEmail: "liam@example.test" },
    { ...other, id: "01afbbcb" + admin.id.slice(8), category: "account", priority: "low", status: "closed",
      subject: "Update my address", description: "I’ve moved. How can I update my address?", requesterEmail: "nina@example.test" },
  ];
}
export let tickets = makeTickets();
export const login = { status: 200 };
export const work = { failure: "", removed: false, photo: "pending", saved: 10, slow: false, expired: false };
const photoId = "a1d62592" + admin.id.slice(8);
const promoId = "b1d62592" + admin.id.slice(8);
const mail = { id: "sent-3", subject: "Your booking is confirmed", lastEvent: "delivered",
  to: ["sam@example.test"], from: "hello@example.test", createdAt: now, tags: [], text: "Confirmed", html: "<p>Confirmed</p>" };

// Both server-rendered lists and the real NextAuth credentials flow use this local API.
const api = createServer((req, res) => {
  const url = new URL(req.url!, "http://localhost");
  const path = url.pathname;
  const endpoint = path.split("/").at(-1);
  function reply(data: unknown, code = 200) {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "http://127.0.0.1:38981",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    });
    res.end(JSON.stringify(data));
  }
  if (req.method === "OPTIONS") return reply({});
  if (path === "/api/auth/login") {
    if (login.status !== 200) return reply({ message: "Private backend details" }, login.status);
    return reply({ accessToken: "fixture", user: admin });
  }
  if (path === "/api/admin/dashboard") return reply(url.searchParams.get("includeCategories") === "true"
    ? { ...dashboard, welpersPerCategory: [{
      categoryId: "1", categoryName: "Cleaning", welperCount: 2,
      subcategories: [{ subcategoryId: "sub", subcategoryName: "Kitchen", welperCount: 1 }],
    }] } : dashboard);
  if (path === "/api/admin/payouts/exceptions") return reply({
    total: 1, totalPages: 1,
    data: [{ id: "ledger", status: "excluded", bookingId, exclusionReason: "stripe_fee_pending", updatedAt: now }],
  });
  if (path.startsWith("/api/admin/payouts/")) {
    const batches = [payout(finance.status, "batch-14", "2026-06-08"), payout("partial", "batch-07", "2026-06-01"),
      payout("completed", "batch-01", "2026-05-25")];
    if (endpoint === "batches") return reply({ data: batches });
    if (endpoint === "recoveries") return reply({ data: [recoveryTask] });
    if (endpoint === "upcoming") return reply({
      payoutDate: url.searchParams.get("payoutDate") ?? "2026-12-21", eligiblePendingCount: 3, eligibleWelperCount: 3,
      eligibleWelperNetCents: 27500, welpers: payout("review", "preview", "").welpers,
    });
    const batch = batches.find(b => b.id === endpoint);
    if (batch) return finance.unavailable ? reply({}, 503) : reply(batch);
  }
  if (work.expired && path.startsWith("/api/admin/")) return reply({}, 401);
  if (endpoint === "promo-codes" && work.slow) return setTimeout(() => reply([]), 800);
  if (work.failure && path.endsWith("/" + work.failure)) return reply({ message: "Unavailable" }, 503);
  const params = url.searchParams;
  if (endpoint === "support-tickets") {
    const status = params.get("status") || "active";
    const owner = params.get("owner");
    const search = params.get("search")?.toLowerCase().replace(/^#/, "") ?? "";
    const data = tickets.filter(t =>
      (status === "active" ? ["open", "in_progress"].includes(t.status) : status === "all" || status === t.status) &&
      (!owner || t.assignedToUserId === (owner === "mine" ? admin.id : null)) &&
      (!params.get("userId") || [t.userId, t.reportedUserId].includes(params.get("userId"))) &&
      (!params.get("bookingId") || t.bookingId === params.get("bookingId")) &&
      (!params.get("priority") || t.priority === params.get("priority")) &&
      (!params.get("category") || t.category === params.get("category")) &&
      [t.id,t.subject,t.requesterEmail,t.bookingId].some(v => v?.toLowerCase().includes(search)));
    return reply({ data, page: 1, totalPages: 1, total: data.length });
  }
  if (path.startsWith("/api/admin/support-tickets/") && req.method === "GET") {
    const ticket = tickets.find(t => t.id === endpoint);
    return ticket ? reply(ticket) : reply({ message: "Ticket not found" }, 404);
  }
  if (path === "/api/admin/reviews") {
    const items = [
      { rating: 2, comment: "The kitchen looked great, but two shelves were left unfinished." },
      { rating: 5, comment: "Alex arrived early, explained each step and left the space spotless." },
      { rating: 4, comment: "Quick communication and friendly service." },
    ].map((item, i) => ({ ...item, id: "review-" + i, createdAt: now, updatedAt: now, reviewerType: "customer",
      reviewer: { id: customerId, name: "Sam Rivera", email: "sam@example.test" }, reviewee: { id: welperId, name: "Alex Chen", email: "alex@example.test" },
      reviewerId: customerId, revieweeId: welperId, bookingId: failedId,
    })).filter(r => (!work.removed || r.id !== "review-0") && r.rating <= Number(params.get("maxRating") || 5)
      && r.rating >= Number(params.get("minRating") || 1) && r.comment.toLowerCase().includes((params.get("search") || "").toLowerCase()));
    return reply({ items, total: items.length, page: 1, limit: 25, totalPages: 1 });
  }
  const photos = ["lawncare", "baking", "tutoring"];
  if (path.startsWith("/demo/") && endpoint && photos.includes(endpoint)) {
    res.writeHead(200, { "Content-Type": "image/jpeg" });
    return res.end(readFileSync("../web/public/marketing/become-welper-" + endpoint + ".jpg"));
  }
  if (endpoint === "portfolio-photos") {
    const items = photos.map((key, i) => ({ id: i === 0 ? photoId : "photo-" + i, welperId,
      welperName: ["Alex Chen", "Maya Patel", "Jordan Lee"][i], createdAt: now, status: i === 0 ? work.photo : "pending",
      url: "http://127.0.0.1:38982/demo/" + key, caption: ["Backyard lawn care", "Custom baking", "One-on-one tutoring"][i],
    })).filter(p => (!params.has("photoId") || params.get("photoId") === p.id)
      && (params.get("status") === "all" || p.status === params.get("status")));
    return reply({ items, total: items.length, page: 1, limit: 24 });
  }
  if (endpoint === "promo-codes") return reply(["WELCOME10", "WINTER25", "SPRING15"].map((code, i) => ({
    id: i === 0 ? promoId : "promo-" + i, code, active: i !== 1, status: ["active", "inactive", "expired"][i],
    percentage: [work.saved,25,15][i], reservedCount: [12,0,0][i], redeemedCount: [82,0,27][i], usageType: "once_per_customer",
    expiresAt: i === 2 ? "2025-04-10T15:00:00Z" : null, revision: admin.id,
  })));
  if (endpoint === "categories") return reply([]);
  if (path.includes("/reports/operations/")) return reply({
    report: endpoint, title: "Monthly revenue", from: params.get("from") ?? "2026-10-01", to: params.get("to") ?? "2026-12-01", generatedAt: now,
    notes: ["Amounts are in Canadian dollars."],
    tables: [{ title: "Monthly totals", columns: [{ key: "month", label: "Month" }, ...["Captured", "Tax", "Fees", "Refunds"].map(label => ({ label, key: label, format: "money" }))],
      rows: [{ month: "October", Captured: 320000, Tax: 26000, Fees: 3200, Refunds: 4500 },
        { month: "November", Captured: 440000, Tax: 32000, Fees: 4100, Refunds: 3200 }],
      totals: { Captured: 760000, Tax: 58000, Fees: 7300, Refunds: 7700 } }],
  });
  if (endpoint === "emails") return reply({ emails: [mail], filters: { limit: 25 }, hasMore: false, generatedAt: now,
    stats: { sampleSize: 1, deliveredOrOpened: 1, bouncedOrFailed: 0, opened: 0, clicked: 0 } });
  if (endpoint === mail.id) return reply(mail);
  if (endpoint === "web-analytics") return reply({ since: params.get("since"), until: params.get("until"), generatedAt: now, environment: "production",
    summary: { visitors: 18, pageviews: 26 }, daily: [{ date: params.get("since"), visitors: 18, pageviews: 26 }],
    topPages: [{ label: "/services", pageviews: 26, visitors: 18 }], topReferrers: [], countries: [], devices: [] });
  if (endpoint === "welper-distribution") return reply({ filters: {}, generatedAt: now, buckets: [
    { city: "Toronto", provinceCode: "ON", countryCode: "CA", welperCount: 18, discoverableCount: 18, activeCount: 18,
      signupIncompleteCount: 0, pendingBackgroundCheckCount: 0, missingCoordinateCount: 18, statusBreakdown: { Active: 18 } }],
    summary: { total: 18, active: 18, discoverable: 18, signupIncomplete: 0, pendingBackgroundCheck: 0, missingCoordinates: 18 } });
  if (endpoint === "audit-logs") {
    if (params.has("ticketId")) return reply({ data: [{ id: "ticket-event", actorUserId: admin.id, createdAt: now,
      action: "admin.support_ticket.update", metadata: { ticketId, changes: { priority: "high" } } }], total: 1, totalPages: 1 });
    const batchId = url.searchParams.get("batchId");
    const disputeId = url.searchParams.get("disputeId");
    const data = batchId || disputeId ? [{ id: "entry", actorUserId: admin.id, createdAt: now,
      action: batchId ? "admin.payout_batch.approve" : "dispute.refund_decision",
      metadata: batchId ? { batchId, status: "completed" } : { disputeId, bookingId },
    }] : [
      { action: "admin.promo.update", metadata: { promoId, code: "WELCOME10", percentage: 10, active: true } },
      { action: "admin.portfolio_photo.moderate", metadata: { photoId, welperId, status: "approved" } },
      { action: "admin.review.delete", metadata: { bookingId, reason: "privacy" } },
    ].filter(row => row.action.includes(params.get("action") || "") &&
      (!params.has("photoId") || row.metadata.photoId === params.get("photoId")) &&
      (!params.has("promoId") || row.metadata.promoId === params.get("promoId")))
      .map((row,i) => ({ ...row, createdAt: now, id: "event-" + i, actorUserId: admin.id }));
    return reply({ data, page: 1, totalPages: 1, total: data.length });
  }
  if (endpoint === "case-2" && !finance.caseClosed) return reply(serviceCase);
  if (endpoint === "exception-case" || endpoint === "recovery-case" || endpoint === "pending-case" || (endpoint === "case-2" && finance.caseClosed)) {
    const recovery = endpoint === "recovery-case";
    return reply({ ...serviceCase, id: endpoint, status: recovery ? "awaiting-recovery" : "awaiting-refund",
      recoveryTask: recovery ? recoveryTask : null, resolution: {
        id: "decision", resolutionType: "partial_refund", refundTargetCents: 6000, refundConfirmedCents: recovery ? 6000 : 2000,
        ...(endpoint === "exception-case" && { refundConfirmedCents: 7045, refundException: "Refund exceeds decision" }),
        refundStatus: recovery ? "succeeded" : "partial", resolvedAt: "2026-12-15T17:00:00Z", resolvedById: admin.id,
        stripeLastSyncedAt: "2026-12-15T17:30:00Z", pendingBookingOutcome: "completed",
      } });
  }
  if (endpoint === "tax-failures") return reply({ data: [{
    id: "tax1", kind: "transaction", bookingId: "booking-42", error: "Tax unavailable", updatedAt: now,
  }] });
  if (path === "/api/disputes/payment-case") return reply({
    ...cases[0], id: "payment-case", subject: "Unexpected payment failure", bookingId: failedId, filerId: customerId,
  });
  if (path === "/api/disputes") return reply({
    data: cases.filter((item) => item.id !== state.removed).map((item) => ({ ...item, status: state.status })), page: Number(url.searchParams.get("page") ?? 1),
    totalPages: state.pages, total: state.pages * 25, limit: 25,
  });
  const item = cases.find((row) => row.id === endpoint);
  if (item) return reply({ ...item, status: state.status });
  if (endpoint === "refund-preview") return reply({ refundableCents: 8500, currency: "CAD" });
  const query = url.searchParams;
  if (endpoint === "users") {
    if (state.failUsers) return reply({}, 503);
    const search = query.get("search") || "";
    const matches = people.filter((person) =>
      (person.email.includes(search) || person.id === search ||
        ("displayName" in person && person.displayName?.includes(search)) ||
        ("handle" in person && "@" + person.handle === search)) &&
      (["accountType", "backgroundCheckStatus", "discoverable", "status"] as const)
        .every((key) => !query.has(key) || String(person[key]) === query.get(key)));
    const offset = Number(query.get("offset"));
    return reply({ users: matches.slice(offset, offset + Number(query.get("limit") ?? 25)), total: matches.length });
  }
  if (path === "/api/admin/bookings") {
    const data = bookings.filter((b) =>
      b.id.startsWith(query.get("reference")?.toLowerCase() ?? "") &&
      (!query.has("status") || b.status === query.get("status")) &&
      (!query.has("paymentIssue") || b.paymentAuthorizationStatus === "failed") &&
      b.scheduledDate >= (query.get("dateFrom") ?? "") && b.scheduledDate <= (query.get("dateTo") ?? "9999-12-31"));
    return reply({
      data: query.get("includeDisplay") === "true" ? data.map((b) => ({ ...b, ...display })) : data,
      total: data.length, totalPages: 1,
    });
  }
  if (path === "/api/admin/jobs") return reply({ data: [job], total: 1, totalPages: 1 });
  if (path === "/api/admin/jobs/" + jobId) return reply(job);
  if (path === "/api/admin/bookings/" + failedId) return reply({
    ...bookings[1], ...display, customerId, serviceOfferingId: jobId,
    paymentAuthorizationFailureMessage: "The card was declined. A new payment method is needed.",
    paymentAuthorizationLastAttemptAt: "2026-12-16T12:00:00Z", paymentAuthorizationAttemptCount: 1,
    paymentAuthorizationDeadlineAt: "2026-12-20T12:00:00Z",
  });
  if (path === "/api/admin/bookings/" + failedId + "/links") return reply({
    jobs: [{ id: jobId, title: job.title, status: job.status }],
    disputes: [{ id: "payment-case", subject: "Unexpected payment failure", status: "open",
      evidenceCount: 2, createdAt: "2026-12-16T13:00:00Z", respondedAt: "2026-12-16T14:00:00Z" }],
  });
  if (endpoint === "links") return reply({ jobs: [], disputes: [] });
  if (path === "/api/admin/users/" + customerId) return reply({
    ...admin, id: customerId, email: "sam.rivera@example.test", accountType: "Customer", signupCompleted: true, createdAt: now, lastLoginAt: now,
  });
  if (path === "/api/admin/users/" + welperId) return reply({
    ...people[1], email: "alex.chen@example.test", signupCompleted: false, verificationStatus: { backgroundCheckStatus: "Failed" },
  });
  if (endpoint === "profile" && path.includes(customerId)) return reply({ type: "customer", firstName: "Sam", lastName: "Rivera",
    onboardingCompleted: true, profileCompletionStatus: "Complete" });
  if (endpoint === "profile" && path.includes(welperId)) return reply({ type: "welper", firstName: "Alex", lastName: "Chen", profileVisibility: "Private" });
  if (endpoint === "signup-state") return reply({ completedSteps: [], nextStep: "welperAvailability" });
  if (endpoint === "offerings") return reply([{ id: jobId, serviceDescription: "Home cleaning\n\nResidential cleaning and move-outs",
    active: true, hourlyRate: 47.5, experienceYears: 3 }]);
  if (endpoint === "jobs") return reply({ data: [job], total: 1, totalPages: 1 });
  if (endpoint === "audit") return reply({ data: [{ id: "audit", actorUserId: admin.id, action: "admin.user.status",
    metadata: { previousStatus: "Pending", status: "Active" }, createdAt: now }], total: 1, totalPages: 1 });
  if (endpoint === "payments") return reply({ data: [{ id: "payment", bookingId: failedId, currency: "cad", amountCents: 9500,
    status: "failed", paymentKind: "hold", createdAt: now }], total: 1, totalPages: 1 });
  if (path === "/api/admin/bookings/" + bookingId) return reply({ ...bookings[0], ...display });
  if (path === "/api/admin/users/" + admin.id) return reply(admin);
  if (endpoint === "profile") return reply({});
  return reply({ message: "Record not found" }, 404);
});

export function setupAdminApi() {
  test.beforeAll(async () => {
    api.listen(38982, "127.0.0.1");
    await once(api, "listening");
  });
  test.afterAll(() => { api.close(); });
}

export function setupAdmin() {
  setupAdminApi();
  test.beforeEach(async ({ page }) => {
    tickets = makeTickets();
    Object.assign(work, { failure: "", removed: false, photo: "pending", saved: 10, slow: false, expired: false });
    Object.assign(finance, { status: "review", key: "review-1", unavailable: false, caseClosed: false });
    state.failUsers = false;
    state.status = "open";
    state.removed = undefined;
    state.pages = 2;
    await page.goto("/login");
    await page.locator("input[type=email]").fill(admin.email);
    await page.locator("input[type=password]").fill("local-test-only");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("Needs attention")).toBeVisible();
  });
}
