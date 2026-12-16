import { expect, test } from "@playwright/test";
import { bookingId, dashboard, setupAdmin, state } from "./admin-fixture";

setupAdmin();

const summary = "**/api/admin/dashboard?includeCategories=false";
const payout = "**/api/admin/payouts/upcoming*";

for (const width of [390, 1366]) {
  test(`Today to review and back keeps the queue and draft stable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const open = page.getByRole("link", { name: /Open disputes/ });
    await expect(open).toBeInViewport();
    await expect(open).toContainText("Oldest case filed 2d ago");
    await open.click();
    await expect(page).toHaveURL("/disputes?status=open");
    await expect(page.getByText(/Oldest filed first/)).toBeVisible();
    const cases = page.getByRole("link", { name: "Open", exact: true });
    await cases.first().click();
    await page.getByRole("link", { name: "Go to decision" }).click();
    await page.getByLabel("Resolution type").selectOption("partial_refund");
    await page.getByLabel("Partial refund amount").fill("25");
    await page.getByLabel("Internal notes").fill("Check receipt");
    state.removed = "case-0";
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByRole("heading", { name: "Booking issue 0" })).toBeVisible();
    await expect(page.getByLabel("Internal notes")).toHaveValue("Check receipt");
    await page.getByRole("button", { name: "Review decision" }).click();
    const record = page.getByRole("button", { name: /Record CAD.*25.00/ });
    await expect(record).toBeVisible();
    const next = page.getByRole("link", { name: "Next case" });
    page.once("dialog", (dialog) => dialog.dismiss());
    await next.click();
    await expect(record).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await next.click();
    await expect(page).toHaveURL("/disputes/case-1");
    await expect(page.getByLabel("Internal notes")).toHaveValue("");
    await page.getByRole("link", { name: "Back to queue" }).click();
    await expect(page).toHaveURL("/disputes?status=open");
    await expect(cases.first()).toBeFocused();
    await expect(cases.first()).toHaveAttribute("href", "/disputes/case-1");
  });
}

test("escalations open read-only and the last row offers a return instead of wrapping", async ({ page }) => {
  state.status = "escalated";
  await page.getByText("Escalated disputes").click();
  await page.getByRole("link", { name: "Open", exact: true }).last().click();
  await expect(page.getByText(/Escalated for specialist review/)).toBeVisible();
  await expect(page.getByText("Resolution type")).toHaveCount(0);
  await expect(page.getByText("Next case")).toHaveCount(0);
  await expect(page.getByText("End of this page")).toBeVisible();
  await page.getByText("Back to queue").click();
  await expect(page).toHaveURL("/disputes?status=escalated");
});

test("slow and empty work queues stay distinct while payout is available", async ({ page }) => {
  const empty = {
    ...dashboard, supportTickets: { open: 0, inProgress: 0, closed: 0 }, disputes: { open: 0, inReview: 0, escalated: 0 },
    users: { ...dashboard.users, welpersPending: 0, welpersSignupIncomplete: 0, welpersBgFailed: 0, welpersBgInProgress: 0 },
    bookings: { ...dashboard.bookings, currentlyDisputed: 0 },
    paymentOperations: { awaitingRefunds: 0, authorizationFailures: 0, transferRecoveries: 0, taxFailures: 0, payoutExceptions: 0 },
  };
  const pending = Promise.withResolvers<void>();
  await page.route(summary, async (route) => {
    await pending.promise;
    await route.fulfill({ json: empty });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Loading work queues…")).toBeVisible();
  await expect(page.getByText("Open payouts")).toBeVisible();
  await expect(page.getByText(/No urgent work/)).toHaveCount(0);
  pending.resolve();
  await expect(page.getByText(/No urgent work/)).toBeVisible();
  await expect(page.getByText("Waiting on others")).toHaveCount(0);
  await expect(page.getByText("Follow-up")).toHaveCount(0);
});

test("failed sections retry independently and failed refreshes label older data", async ({ page }) => {
  await page.route(summary, (route) => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await expect(page.getByText(/Queues and marketplace unavailable/)).toBeVisible();
  await expect(page.getByText(/No urgent work/)).toHaveCount(0);
  await expect(page.getByText("Open payouts")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open disputes" })).toHaveAttribute("href", "/disputes?status=open");
  await page.unroute(summary);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Needs attention")).toBeVisible();
  await page.route(payout, (route) => route.fulfill({ status: 503, json: {} }));
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/Next payout could not refresh/)).toBeVisible();
  await expect(page.getByText("Open disputes")).toBeVisible();
  await page.unroute(payout);
  await page.route(summary, (route) => route.abort());
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/Queues and marketplace could not refresh/)).toBeVisible();
  await expect(page.getByText("Open disputes")).toBeVisible();
});

test("expired access hides cached figures and offers sign-in", async ({ page }) => {
  await page.route(summary, (route) => route.fulfill({ status: 401, json: {} }));
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/Sign in again/)).toBeVisible();
  await expect(page.getByText("Open payouts")).toHaveCount(0);
  await expect(page.getByText("Open disputes")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("exception queue and expandable category report show the underlying records", async ({ page }) => {
  await page.getByText("Payout exceptions").click();
  await expect(page.getByText("Waiting for Stripe fee", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Booking / })).toHaveAttribute("href", "/bookings/" + bookingId);
  await page.getByText("← Today").click();
  await page.getByText("Welpers by service category").click();
  await page.getByRole("button", { name: "Cleaning" }).click();
  await expect(page.getByText("Kitchen")).toBeVisible();
  await expect(page.getByText("20%")).toBeVisible();
});
