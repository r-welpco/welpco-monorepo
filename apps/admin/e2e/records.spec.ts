import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { admin, bookingId, setupAdmin, state } from "./admin-fixture";

test.describe("before hydration", () => {
  test.use({ javaScriptEnabled: false });
  test("sign-in cannot send credentials in the URL", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("form")).toHaveAttribute("method", "post");
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
  });
});

async function search(page: Page, value: string) {
  const input = page.getByRole("searchbox");
  await input.fill(value);
  await input.press("Enter");
}

async function exportMatches(page: Page, kind: string) {
  await expect(page.getByRole("main").getByText("All matches · up to 5,000")).toBeVisible();
  const [request, file] = await Promise.all([
    page.waitForRequest((r) => r.method() === "GET" && r.url().includes("/api/admin/" + kind + "?")),
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  const params = new URL(request.url()).searchParams;
  expect(params.get("limit")).toBe("100");
  return { params, csv: await readFile(await file.path(), "utf8") };
}

test.describe("record lists", () => {
  setupAdmin();

  for (const width of [1366, 1024, 768, 390, 360]) {
    test("actions stay visible and previews return keyboard focus at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: width === 360 || width === 768 ? "dark" : "light" });
      for (const kind of ["users", "bookings"]) {
        await page.goto("/" + kind);
        const view = page.getByRole("link", { name: "View", exact: true });
        await expect(view.first()).toBeInViewport({ ratio: 1 });
        await expect(view.nth(1)).toBeInViewport({ ratio: 1 });
        const firstPreview = page.getByRole("button", { name: "Preview" }).first();
        const previewBox = await firstPreview.boundingBox();
        const viewBox = await view.first().boundingBox();
        expect(previewBox!.x + previewBox!.width).toBeLessThanOrEqual(viewBox!.x);
        expect(previewBox!.y).toBe(viewBox!.y);
        if (width <= 390) {
          expect(viewBox!.height).toBeGreaterThanOrEqual(44);
          expect(previewBox!.height).toBeGreaterThanOrEqual(44);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        const preview = page.getByRole("button", { name: "Preview" }).nth(kind === "users" ? 12 : 1);
        await preview.scrollIntoViewIfNeeded();
        await preview.focus();
        const top = await page.evaluate(() => scrollY);
        await preview.press("Enter");
        const sheet = page.getByRole("dialog");
        await expect(sheet).toBeVisible();
        await expect(sheet.getByRole("link", { name: /Open full/ })).toBeInViewport({ ratio: 1 });
        expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.keyboard.press("Tab");
        const body = sheet.getByRole("article");
        await expect(body).toBeFocused();
        expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        if (await body.evaluate((el) => el.scrollHeight > el.clientHeight)) {
          await page.keyboard.press("PageDown");
          await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        }
        await page.keyboard.press("Escape");
        await expect(preview).toBeFocused();
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
      }
    });
  }

  for (const width of [1366, 360]) {
    test("find a Welper by name and handle in both searches at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/users");
      await search(page, "Félix Li");
      await expect(page.getByRole("main")).toContainText("@li-home");
      await expect(page.getByRole("button", { name: "Preview" })).toHaveCount(1);
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog");
      for (const term of ["Li", "@li-home"]) {
        await dialog.getByRole("combobox").fill(term);
        await expect(dialog.getByRole("option").filter({ hasText: "Félix Li" })).toContainText("a1@example.test");
        await expect(dialog.getByRole("status")).not.toHaveText("Searching…");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  test("find an email, preserve sort and return to the same record", async ({ page }) => {
    await page.goto("/users?offset=25");
    await search(page, admin.email);
    await expect(page).toHaveURL("/users?search=admin%40example.test");
    await page.getByRole("combobox", { name: "Sort records" }).selectOption("lastLoginAt:desc");
    await expect(page.getByText("Last sign-in", { exact: true })).toBeVisible();
    const url = page.url();
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByRole("dialog")).toContainText(admin.id);
    await page.getByRole("link", { name: "Open full user" }).click();
    await expect(page).toHaveURL("/users/" + admin.id);
    await page.getByText("← Users").click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("link", { name: "View", exact: true })).toBeFocused();
    await page.getByRole("link", { name: /Remove Search/ }).click();
    await expect(page).toHaveURL("/users?sortBy=lastLoginAt&sortDir=desc");
    await page.getByRole("link", { name: "Failed checks" }).click();
    await expect(page.getByText("Background check failed", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Remove Background check/ }).click();
    await expect(page.getByText("25 users", { exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Sort records" })).toHaveValue("lastLoginAt:desc");
  });

  test("export includes every matching user from the first page, even on page two", async ({ page }) => {
    await page.goto("/users?status=Active&sortBy=email&sortDir=asc");
    await page.getByRole("link", { name: "Next", exact: true }).click();
    await expect(page).toHaveURL(/offset=25/);
    await expect(page.getByRole("link", { name: "Previous", exact: true })).toBeVisible();
    const { params, csv } = await exportMatches(page, "users");
    expect(Object.fromEntries(params)).toMatchObject({ offset: "0", status: "Active", sortBy: "email", sortDir: "asc" });
    expect(csv.split("\r\n")).toHaveLength(27);
    expect(csv).toContain(admin.email);
    await page.getByRole("combobox", { name: "Sort records" }).selectOption("createdAt:desc");
    await expect(page).toHaveURL("/users?status=Active");
  });

  test("phone search handles the printed reference, full ID, preview, return and CSV", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/bookings?status=disputed&sortBy=scheduledDate&sortDir=asc");
    const reference = bookingId.slice(0, 8);
    await search(page, "#" + reference);
    await expect(page).toHaveURL(new RegExp("reference=" + reference));
    // The address changes before the filtered rows replace the old ones.
    await expect(page.getByText("Sam → Alex")).toHaveCount(1);
    await expect(page.getByText("Dec 20, 2026", { exact: true })).toBeVisible();
    const url = page.url();
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByRole("dialog")).toContainText(bookingId);
    await page.getByRole("link", { name: "Open full booking" }).click();
    await expect(page).toHaveURL("/bookings/" + bookingId);
    await page.getByText("← Bookings").click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("link", { name: "View", exact: true })).toBeFocused();
    await search(page, bookingId);
    await expect(page.getByRole("link", { name: /Remove Booking ID/ })).toContainText(bookingId);
    const { params, csv } = await exportMatches(page, "bookings");
    expect(Object.fromEntries(params)).toMatchObject({ page: "1", reference: bookingId, status: "disputed", sortBy: "scheduledDate", sortDir: "asc" });
    expect(params.has("includeDisplay")).toBe(false);
    expect(csv.split("\r\n")).toHaveLength(2);
    expect(csv).toContain(bookingId);
    expect(csv).not.toContain("customerFirstName");
  });

  test("phone filters discard cancelled edits, explain invalid dates and recover from empty results", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/bookings");
    await page.getByLabel("Choose view").selectOption({ label: "Payment issues" });
    // The unfiltered list can already show this label, and the tools remount when the view
    // loads: wait for the view itself, or the sheet opens on the old page and is torn down.
    await expect(page).toHaveURL(/paymentIssue=true/);
    await expect(page.getByText("Payment issue", { exact: true })).toBeVisible();
    const filters = page.getByRole("button", { name: "More filters" });
    await filters.click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Scheduled from").fill("2026-12-22");
    await sheet.getByRole("button", { name: "Close" }).click();
    await filters.click();
    await expect(sheet.getByLabel("Scheduled from")).toHaveValue("");
    await sheet.getByLabel("Scheduled from").fill("2026-12-22");
    await sheet.getByLabel("Scheduled to").fill("2026-12-19");
    await sheet.getByText("Apply filters").click();
    await expect(sheet.getByRole("alert")).toContainText("end date");
    await sheet.getByLabel("Scheduled to").fill("2026-12-25");
    await sheet.getByText("Apply filters").click();
    await expect(page.getByText("No matching bookings")).toBeVisible();
    await page.getByText("Clear filters").click();
    await expect(page).toHaveURL("/bookings");
    await search(page, "bad");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("full booking ID");
    await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  });

  test("a failed users request can retry without losing the query", async ({ page }) => {
    state.failUsers = true;
    await page.goto("/users?search=admin");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not load users");
    state.failUsers = false;
    await page.getByRole("link", { name: "Retry" }).click();
    await expect(page.getByRole("searchbox")).toHaveValue("admin");
    await expect(page.getByRole("main").getByText("1 user", { exact: true })).toBeVisible();
  });
});
