import { expect, test, type Page } from "@playwright/test";
import { admin, setupAdmin, work } from "./admin-fixture";

setupAdmin();

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [1366, 390]) {
  test("queue views share selection and touch targets at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    let selectedBackground: string | undefined;
    for (const [path, name] of [
      ["/jobs", "Job views"],
      ["/support-tickets", "Support queues"],
      ["/portfolio", "Photo status"],
      ["/audit-logs", "Common actions"],
    ]) {
      await page.goto(path);
      const nav = page.getByRole("navigation", { name });
      const current = nav.locator('[aria-current="page"]');
      await expect(current).toHaveCount(1);
      const background = await current.evaluate(el => getComputedStyle(el).backgroundColor);
      selectedBackground ??= background;
      expect(background).toBe(selectedBackground);
      const other = nav.locator("a:not([aria-current])").first();
      expect(await other.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(background);
      if (width === 390) {
        expect(await nav.getByRole("link").evaluateAll(links =>
          links.every(link => link.getBoundingClientRect().height >= 44))).toBe(true);
      }
      await fits(page);
    }
    await page.goto("/audit-logs?action=missing");
    await expect(page.getByText("No entries match this view")).toBeVisible();
    await page.getByRole("link", { name: "View all activity" }).click();
    await expect(page).toHaveURL("/audit-logs");
  });

  test("review moderation, cancellation, removal and filtered return at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/reviews");
    await page.getByRole("link", { name: "1–2 stars" }).click();
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(page).toHaveURL(/maxRating=2/);
    const booking = page.getByRole("link", { name: /Booking db50/ });
    await booking.click();
    await page.getByRole("link", { name: "← Reviews" }).click();
    await expect(booking).toBeFocused();
    await expect(page).toHaveURL(/maxRating=2/);
    const moderate = page.getByRole("button", { name: /Moderate review/ });
    await moderate.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(moderate).toBeFocused();
    await moderate.click();
    const remove = page.getByRole("button", { name: "Remove permanently" });
    const requests: string[] = [];
    await page.route("**/reviews/review-0*", route => {
      requests.push(route.request().url());
      work.removed = true;
      return route.fulfill({ status: 204 });
    });
    await remove.click();
    expect(requests).toHaveLength(0);
    await page.getByLabel("Reason for removal").selectOption("privacy");
    await remove.click();
    await expect(page.getByText("No matching reviews")).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain("reason=privacy");
    await fits(page);
  });

  test("portfolio decision includes the reviewed status and public reason at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/portfolio");
    await fits(page);
    const inspect = page.getByRole("button", { name: "Inspect photo by Alex Chen" });
    await inspect.press("Enter");
    await expect(page.getByRole("button", { name: "Approve photo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(inspect).toBeFocused();
    await inspect.click();
    await page.getByRole("button", { name: "Reject…" }).click();
    await page.getByLabel(/Reason for the welper/).fill("  Please remove the address.  ");
    await fits(page);
    const requests: unknown[] = [];
    await page.route("**/portfolio-photos/*", route => {
      requests.push(route.request().postDataJSON());
      work.photo = "rejected";
      return route.fulfill({ json: { status: "rejected" } });
    });
    await page.getByRole("button", { name: "Reject and notify" }).click();
    await expect(page.getByText("Photo rejected · Alex Chen")).toBeVisible();
    await expect(inspect).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Inspect photo by Maya Patel" })).toBeFocused();
    expect(requests).toEqual([{ expectedStatus: "pending", status: "rejected", rejectionReason: "Please remove the address." }]);
    await page.getByRole("link", { name: "Rejected", exact: true }).click();
    await expect(inspect).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);
  });

  test("promo status, explicit review and history at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/promo-codes?status=active");
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(page.getByText("SPRING15")).toHaveCount(0);
    await page.getByRole("link", { name: "History" }).click();
    await expect(page.getByText("promo · update")).toBeVisible();
    await page.getByRole("link", { name: "← Promo codes" }).click();
    await expect(page).toHaveURL("/promo-codes?status=active");
    const requests: unknown[] = [];
    await page.route("**/promo-codes/*", route => {
      requests.push(route.request().postDataJSON());
      work.saved = 25;
      return route.fulfill({ json: { percentage: 25 } });
    });
    await page.getByRole("button", { name: "Edit WELCOME10" }).click();
    await page.getByLabel("Discount (%)").fill("25");
    await page.getByRole("button", { name: "Review settings" }).click();
    await expect(page.getByText(/Welpco could lose money/)).toBeVisible();
    await fits(page);
    expect(requests).toHaveLength(0);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("article").getByText(/25% off/)).toBeVisible();
    expect(requests).toEqual([{ expectedRevision: admin.id, percentage: 25, active: true, usageType: "once_per_customer", expiresAt: null }]);
  });

  test("report search, readable revenue, export and return at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/reports");
    await page.getByLabel("Find a report").fill("tax");
    await page.getByRole("button", { name: "Search reports" }).click();
    await expect(page).toHaveURL("/reports?search=tax");
    const revenue = page.getByRole("link", { name: /Revenue and tax summary/ });
    await revenue.click();
    await expect(page.getByText("$7,600.00")).toBeVisible();
    await page.getByText("$7,600.00").scrollIntoViewIfNeeded();
    await expect(page.getByText("$7,600.00")).toBeInViewport();
    await fits(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    expect((await download).suggestedFilename()).toContain("revenue-2026-10-01");
    await page.getByRole("link", { name: "← Reports" }).click();
    await expect(page).toHaveURL("/reports?search=tax");
    await expect(revenue).toBeFocused();
  });
}

test("filters survive audit CSV and following related records", async ({ page }) => {
  await page.goto("/audit-logs");
  await page.getByRole("navigation", { name: "Common actions" }).getByText("Photos").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("link", { name: "Filter by actor" }).click();
  await expect(page.getByLabel("Actor account ID")).toHaveValue(admin.id);
  const request = page.waitForRequest(r => r.method() === "GET" && r.url().includes("/api/admin/audit-logs?"));
  await page.getByRole("button", { name: "Export CSV" }).click();
  const query = new URL((await request).url()).searchParams;
  expect(query.get("action")).toBe("portfolio");
  expect(query.get("actorUserId")).toBe(admin.id);
  await page.getByRole("link", { name: /Related activity/ }).click();
  await expect(page).toHaveURL(/audit-logs\?photoId=/);
  await page.getByRole("link", { name: "← Portfolio" }).click();
  await expect(page.getByRole("heading", { name: "Portfolio moderation" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("360px screens, report destinations, empty search and email preview", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ["portfolio", "reviews", "promo-codes", "audit-logs", "reports", "reports/welper-annual",
    "reports/web-analytics", "reports/welper-distribution", "reports/welper-categories", "reports/operations/revenue"]) {
    await page.goto("/" + path);
    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
    await fits(page);
  }
  await page.goto("/reports?search=missing");
  await expect(page.getByText("No matching reports")).toBeVisible();
  await page.goto("/reports/emails?lastEvent=delivered");
  await page.getByRole("link", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your booking is confirmed" })).toBeVisible();
  await page.getByRole("link", { name: /Back to sent emails/ }).click();
  await expect(page).toHaveURL("/reports/emails?lastEvent=delivered");
  await fits(page);
});

test("a failed request never appears as empty data, and expiry prevents editing", async ({ page }) => {
  for (const name of ["reviews", "portfolio-photos", "audit-logs", "promo-codes", "emails", "web-analytics", "revenue"]) {
    work.failure = name;
    const path = ({ "portfolio-photos": "portfolio", emails: "reports/emails", "web-analytics": "reports/web-analytics", revenue: "reports/operations/revenue" } as Record<string,string>)[name] ?? name;
    await page.goto("/" + path);
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await expect(page.getByText("Create promo code")).toHaveCount(0);
    await expect(page.getByText("No matching reviews")).toHaveCount(0);
    work.failure = "";
    await page.getByRole("main").getByRole("alert").getByText("Retry", { exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  }
  work.expired = true;
  await page.goto("/promo-codes");
  await expect(page.getByRole("button", { name: "Sign in again" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create promo code" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.locator('input[type="email"]')).toBeVisible();
});

test("slow promo loading and a conflicting update", async ({ page }) => {
  work.slow = true;
  await page.getByRole("link", { name: "Promo codes", exact: true }).click();
  await expect(page.getByText("Loading…")).toBeVisible();
  await expect(page.getByText("No promo codes yet")).toBeVisible();
  work.slow = false;
  await page.reload();
  await page.route("**/promo-codes/*", r => r.fulfill({ status: 409, json: { message: "Changed by another operator" } }));
  await page.getByRole("button", { name: "Edit WELCOME10" }).click();
  await page.getByLabel("Discount (%)").fill("20");
  await page.getByRole("button", { name: "Review settings" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changed by another operator")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload saved codes" })).toBeVisible();
});

test("unavailable photos cannot be approved", async ({ page }) => {
  await page.route("**/demo/lawncare", route => route.abort());
  await page.goto("/portfolio");
  await page.getByRole("button", { name: "Inspect photo by Alex Chen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Photo unavailable/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Approve photo" })).toHaveCount(0);
});

test("new promo codes start inactive and use Toronto expiry", async ({ page }) => {
  await page.goto("/promo-codes");
  const requests: unknown[] = [];
  await page.route("**/promo-codes", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { code: "WINTER-10" } });
  });
  await page.getByRole("button", { name: "Create promo code" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Code", { exact: true }).fill("winter-10");
  await dialog.getByLabel(/Expiry/).fill("2030-01-01T17:00");
  await dialog.getByRole("button", { name: "Review settings" }).click();
  await dialog.getByRole("button", { name: "Create WINTER-10" }).click();
  await expect(page.getByText("WINTER-10 saved")).toBeVisible();
  expect(requests).toEqual([{ code: "WINTER-10", active: false, usageType: "once_per_customer", percentage: 10, expiresAt: "2030-01-01T22:00:00.000Z" }]);
});

test("area results are readable before opening filters on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reports/welper-distribution");
  await expect(page.getByText("Total in scope")).toBeInViewport();
  const city = page.getByText("Toronto, ON, CA");
  await city.scrollIntoViewIfNeeded();
  await expect(city).toBeInViewport();
  await expect(page.getByRole("link", { name: "View users" })).toHaveAttribute("href", /provinceCode=ON&city=Toronto/);
  await page.locator("main summary").click();
  await expect(page.getByLabel("Scope", { exact: true })).toBeVisible();
  await fits(page);
});
