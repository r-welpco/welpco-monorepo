import { expect, test, type Page } from "@playwright/test";
import { customerId, failedId, jobId, setupAdmin, welperId } from "./admin-fixture";

setupAdmin();

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [1366, 390]) {
  test("trace a payment issue across both people, a job and a dispute at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const list = "/bookings?paymentIssue=true";
    await page.goto(list);
    const view = page.getByRole("link", { name: "View", exact: true });
    await view.click();
    await expect(page).toHaveURL("/bookings/" + failedId);
    const back = page.getByRole("link", { name: "← Booking #" + failedId.slice(0, 8) });
    await expect(page.getByText("Review payment authorization")).toBeInViewport();
    await expect(page.getByRole("link", { name: "Open dispute" })).toBeInViewport();
    await fits(page);
    await page.getByRole("link", { name: "View payment" }).click();
    await expect(page.getByText("Refresh from Stripe")).toBeVisible();
    await expect(page.locator("#payment")).toBeInViewport();
    await page.getByRole("link", { name: "Customer Sam" }).click();
    await expect(page).toHaveURL("/users/" + customerId);
    await expect(page.getByRole("heading", { name: "Sam Rivera" })).toBeVisible();
    const history = page.getByRole("region", { name: "Account history" });
    await expect(history.getByText("Payment issue")).toBeVisible();
    await history.getByText("Payments", { exact: true }).click();
    await expect(history).toContainText("Authorization · 95.00 CAD");
    await fits(page);
    await history.getByRole("link").click();
    await expect(page).toHaveURL("/bookings/" + failedId);
    await page.getByRole("link", { name: "Welper Alex" }).click();
    await expect(page).toHaveURL("/users/" + welperId);
    await expect(page.getByText(/Profile is private/)).toContainText("Background check failed");
    await history.getByText("Jobs", { exact: true }).click();
    await history.getByRole("link", { name: /Move-out cleaning/ }).click();
    await expect(page).toHaveURL("/jobs/" + jobId);
    await expect(page.getByRole("link", { name: /Alex Chen/ })).toHaveAttribute("href", "/users/" + welperId);
    await expect(page.getByRole("link", { name: /Linked booking/ })).toHaveAttribute("href", "/bookings/" + failedId);
    await fits(page);
    await back.click();
    await page.getByRole("link", { name: "Open dispute" }).click();
    await expect(page).toHaveURL("/disputes/payment-case");
    await expect(page.getByText("Unexpected payment failure").first()).toBeVisible();
    await fits(page);
    await back.click();
    await expect(page).toHaveURL("/bookings/" + failedId);
    await page.getByText("← Bookings").click();
    await expect(page).toHaveURL(list);
    await expect(view).toBeFocused();
  });
}

test("jobs link directly to the correct booking and retain filters on return", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const jobs = "/jobs?status=converted_to_booking";
  await page.goto(jobs);
  const link = page.getByRole("link", { name: "Booking #" + failedId.slice(0, 8) });
  await fits(page);
  await link.click();
  await expect(page).toHaveURL("/bookings/" + failedId);
  await page.getByText("← Jobs").click();
  await expect(page).toHaveURL(jobs);
  await expect(link).toBeFocused();
});

test("account actions require a reason, preview and explicit confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const writes: unknown[] = [];
  await page.route("**/users/" + customerId + "/status", async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: { status: "Suspended", statusChangeReasonCode: "other" } });
  });
  await page.goto("/users/" + customerId);
  const manage = page.getByRole("button", { name: "Manage account" });
  const modal = page.getByRole("dialog");
  await manage.click();
  await modal.getByLabel("New status").selectOption("Suspended");
  const review = modal.getByRole("button", { name: "Review change" });
  await expect(review).toBeDisabled();
  await modal.getByRole("combobox", { name: "Reason" }).selectOption("other");
  await expect(review).toBeDisabled();
  await modal.getByLabel("Details (required)").fill("  Review requested  ");
  await review.click();
  await expect(modal).toContainText("sam.rivera@example.test");
  await expect(modal).toContainText("Active → Suspended");
  await modal.getByText("Edit").click();
  await review.click();
  expect(writes).toEqual([]);
  await modal.getByText("Confirm change").click();
  await expect(modal.getByRole("status")).toContainText("Account status · Suspended · other");
  expect(writes).toEqual([{ status: "Suspended", reasonCode: "other", reasonDetail: "Review requested" }]);
  await modal.getByText("Done").click();
  await expect(manage).toBeFocused();
  await manage.click();
  await modal.getByRole("combobox", { name: "Action" }).selectOption("unlock");
  await review.click();
  await page.keyboard.press("Escape");
  await expect(manage).toBeFocused();
});

test("history is on demand and distinguishes pending, empty, failed and expired responses", async ({ page }) => {
  let calls = 0;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/users/*/payments?*", async (route) => {
    calls++;
    if (calls === 1) {
      await gate;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { total: 0, data: [], totalPages: 0 } });
  });
  await page.goto("/users/" + customerId);
  const history = page.getByRole("region", { name: "Account history" });
  await expect(history).toContainText("Home cleaning");
  expect(calls).toBe(0);
  await history.getByText("Payments").click();
  await expect(history).toContainText("Loading payments");
  finish();
  await expect(history.getByRole("alert")).toContainText("Could not load payments");
  await history.getByText("Retry").click();
  await expect(history).toContainText("No payments recorded");
  await history.getByText("Audit").click();
  await expect(history).toContainText("Pending → Active");
  await page.route("**/users/*/jobs?*", (route) => route.fulfill({ status: 401, json: {} }));
  await history.getByText("Jobs").click();
  await expect(history.getByRole("button", { name: "Sign in again" })).toBeVisible();
});

test("reviewed profile and screening updates use the server response and preserve rejected changes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const path = "**/users/" + welperId;
  const writes: unknown[] = [];
  await page.route(path + "/profile-flags", (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { profileCompletionStatus: "Complete", onboardingCompleted: false } });
  });
  await page.route(path + "/background-check", (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 400, json: { message: "Screening update refused" } });
  });
  await page.goto("/users/" + welperId);
  const manage = page.getByRole("button", { name: "Manage account" });
  const dialog = page.getByRole("dialog");
  const action = dialog.getByRole("combobox", { name: "Action" });
  await manage.click();
  await action.selectOption("profile");
  await dialog.getByLabel("Profile complete").check();
  await dialog.getByText("Review change").click();
  await expect(dialog).toContainText("Profile incomplete");
  await dialog.getByText("Confirm change").click();
  await expect(dialog).toContainText("Profile · Complete");
  await dialog.getByText("Done").click();
  await manage.click();
  await action.selectOption("bg");
  await dialog.getByLabel("Background check status").selectOption("In Progress");
  await dialog.getByText("Review change").click();
  await expect(dialog).toContainText("Failed → In Progress");
  await dialog.getByText("Confirm change").click();
  await expect(dialog.getByRole("alert")).toContainText("Screening update refused");
  await expect(dialog).not.toContainText("Recorded result");
  expect(writes).toEqual([{ profileComplete: true }, { status: "In Progress" }]);
  expect(errors).toEqual([]);
});

test("history requests the next page only when selected and resets when switching sections", async ({ page }) => {
  const pages: string[] = [];
  await page.route("**/users/*/audit?*", (route) => {
    const number = new URL(route.request().url()).searchParams.get("page")!;
    pages.push(number);
    return route.fulfill({ json: {
      data: [{ id: number, actorUserId: customerId, createdAt: "2026-12-15T12:00:00Z", action: number === "1" ? "admin.user.unlock" : "admin.user.status" }],
      total: 6, totalPages: 2,
    } });
  });
  await page.goto("/users/" + customerId);
  const history = page.getByRole("region", { name: "Account history" });
  await history.getByText("Audit").click();
  await expect(history).toContainText("Account unlocked");
  expect(pages).toEqual(["1"]);
  await history.getByText("Next").click();
  await expect(history).toContainText("Account status changed");
  expect(pages).toEqual(["1", "2"]);
  await history.getByText("Jobs").click();
  await expect(history).toContainText("Move-out cleaning");
  await history.getByText("Audit").click();
  await expect(history).toContainText("Page 1 of 2");
});

test("a short scroll never leaves a related record's return link behind the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/bookings/" + failedId);
  const customer = page.getByRole("link", { name: "Customer Sam" });
  await customer.focus();
  await page.evaluate(() => window.scrollTo(0, 38));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/users/" + customerId);
  const back = page.getByRole("link", { name: /← Booking #/ });
  await expect(back).toBeVisible();
  const toolbar = await page.locator(".admin-toolbar").boundingBox();
  expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(toolbar!.y + toolbar!.height);
});
