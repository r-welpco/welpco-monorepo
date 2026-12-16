import { test, expect } from "@playwright/test";
import type { DisputeStatusApi } from "../lib/services/dispute-service";
import { setupAdmin, state } from "./admin-fixture";

setupAdmin();

test("the attention queues point to the relevant filters and tax rows", async ({ page }) => {
  const routes = {
    "Escalated disputes": "/disputes?status=escalated",
    "Open disputes": "/disputes?status=open",
    "Refunds to issue in Stripe": "/disputes?status=awaiting-refund",
    "Card authorization failures": "/bookings?paymentIssue=true",
    "Transfers to reverse": "/payouts#recoveries",
    "Payout exceptions": "/payouts/exceptions",
    "Tax calculation failures": "/payouts#tax-failures",
    "Failed background checks": "/users?accountType=Welper&backgroundCheckStatus=Failed",
    "Disputes in review": "/disputes?status=in-review",
    "Bookings on hold for a dispute": "/bookings?status=disputed",
  };
  for (const [label, href] of Object.entries(routes)) {
    await expect(page.getByRole("link").filter({ hasText: label })).toHaveAttribute("href", href);
  }
  await page.getByText("Account status").click();
  const otherDestinations = [
    "/bookings", "/reports/operations/revenue", "/users?accountType=Welper&discoverable=true",
    "/users?accountType=Customer", "/users?accountType=Welper&signupCompleted=false",
    "/users?accountType=Welper&status=Pending", "/users?accountType=Welper&backgroundCheckStatus=In+Progress",
    "/reports/operations/welper-onboarding", "/payouts", "/users?status=Active", "/users?status=Pending",
    "/users?status=Suspended", "/users?status=Deactivated", "/audit-logs",
  ];
  const links = page.getByRole("main").getByRole("link");
  await expect.poll(() => links.evaluateAll((items) => items.map((item) => item.getAttribute("href"))))
    .toEqual(expect.arrayContaining(otherDestinations));
  await page.getByText("Tax calculation failures").click();
  await expect(page.getByText("Tax unavailable")).toBeInViewport();
  await expect(page).toHaveURL(/payouts#tax-failures$/);
});

for (const back of ["browser", "in-app"]) {
  test(back + " return restores the filtered page and row", async ({ page }) => {
    const origin = "/disputes?status=open&page=2";
    await page.goto(origin);
    const link = page.getByRole("link", { name: "Open", exact: true }).nth(18);
    await link.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBeGreaterThan(0);
    await link.click();
    await expect(page.getByText("Resolution type")).toBeVisible();
    if (back === "browser") await page.goBack();
    else {
      state.removed = "case-18";
      await page.getByRole("link", { name: "← Disputes" }).click();
    }
    await expect(page).toHaveURL(origin);
    await expect(link).toBeFocused();
    await expect(link).toHaveAttribute("href", back === "browser" ? "/disputes/case-18" : "/disputes/case-19");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(y, 0);
  });
}

test("when the final filtered page disappears, return to the preceding page", async ({ page }) => {
  await page.goto("/disputes?status=open&page=2");
  const links = page.getByRole("link", { name: "Open", exact: true });
  await links.first().click();
  const back = page.getByRole("link", { name: "← Disputes" });
  await expect(back).toBeVisible();
  state.pages = 1;
  state.removed = "case-0";
  await back.click();
  await expect(page).toHaveURL("/disputes?status=open");
  await expect(links.last()).toBeFocused();
});

test("a sorted user list preserves its offset and sort order", async ({ page }) => {
  const url = "/users?offset=25&sortBy=email&sortDir=asc";
  await page.goto(url);
  const record = page.getByRole("link", { name: "View", exact: true });
  await record.click();
  await page.getByText("← Users").click();
  await expect(page).toHaveURL(url);
  await expect(record).toBeFocused();
});

test("direct links and non-resolvable states give accurate next steps", async ({ page }) => {
  const states = {
    escalated: "Escalated for specialist review", withdrawn: "The filer withdrew", closed: "This case is closed",
    resolved: "Resolution complete", "awaiting-refund": "Check the remaining refund", "awaiting-recovery": "outstanding transfer reversal",
  } as const;
  for (const [key, text] of Object.entries(states)) {
    state.status = key as DisputeStatusApi;
    await page.goto("/disputes/case-1");
    await expect(page.getByRole("main").getByText(text)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Resolution type" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "← Disputes" })).toHaveAttribute("href", "/disputes");
  }
});

for (const kind of ["refund", "partial_refund"]) {
  test(kind + " requires review and submits once", async ({ page }) => {
    const requests: unknown[] = [];
    await page.route("**/case-1/resolution", async (route) => {
      requests.push(route.request().postDataJSON());
      state.status = "awaiting-refund";
      await route.fulfill({ json: { stripeRefund: { status: "pending" } } });
    });
    await page.goto("/disputes/case-1");
    const type = page.getByRole("combobox", { name: "Resolution type" });
    const amount = page.getByRole("textbox", { name: "Partial refund amount" });
    await type.selectOption("partial_refund");
    await amount.fill("25");
    await type.selectOption("refund");
    await expect(amount).toHaveCount(0);
    await expect(page.getByText(/Refundable balance.*85.00/)).toBeVisible();
    if (kind === "partial_refund") {
      await type.selectOption(kind);
      await expect(amount).toHaveValue("");
      for (const invalid of ["0", "85.01", "1.234"]) {
        await amount.fill(invalid);
        await page.getByRole("button", { name: "Review decision" }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("positive amount");
      }
      await amount.fill("25");
    }
    await page.getByRole("combobox", { name: "Booking outcome" }).selectOption("cancelled");
    await page.getByRole("button", { name: "Review decision" }).click();
    await expect(page.getByRole("main").getByText(/Participants will see/)).toBeVisible();
    const confirm = page.getByRole("button", { name: kind === "refund" ? /Record CAD.*85.00/ : /Record CAD.*25.00/ });
    expect(requests).toHaveLength(0);
    await confirm.dblclick();
    await expect(page.getByRole("main").getByText(/Check the remaining refund/)).toBeVisible();
    expect(requests).toEqual([{
      expectedUpdatedAt: "2026-12-15T15:00:00Z", expectedBookingStatus: "disputed",
      resolutionType: kind, bookingOutcome: "cancelled", expectedRefundableCents: 8500, expectedCurrency: "CAD",
      ...(kind === "partial_refund" ? { refundAmount: 25 } : {}),
    }]);
  });
}

test("a changed balance on mobile requires a fresh review", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let available = 8500;
  await page.route("**/case-1/refund-preview", (route) =>
    route.fulfill({ json: { refundableCents: available, currency: "CAD" } }));
  await page.route("**/case-1/resolution", (route) => {
    available = 7000;
    return route.fulfill({ status: 409, json: { message: "The refundable balance changed." } });
  });
  await page.goto("/disputes/case-1");
  await page.getByRole("combobox", { name: "Resolution type" }).selectOption("refund");
  const review = page.getByRole("button", { name: "Review decision" });
  await review.click();
  await page.getByRole("button", { name: /Record CAD.*85.00/ }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("balance changed");
  await expect(page.getByRole("main").getByText(/Refundable balance.*70.00/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Record CAD/ })).toHaveCount(0);
  await review.click();
  await expect(page.getByRole("button", { name: /Record CAD.*70.00/ })).toBeVisible();
});
