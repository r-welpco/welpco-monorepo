import { expect, test, type Page } from "@playwright/test";
import { ADMIN_NAV_GROUPS } from "../lib/admin-nav";
import { admin, bookingId, setupAdmin } from "./admin-fixture";

setupAdmin();

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme} workspace fits phone, tablet and laptop with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const path of ["/", "/disputes?status=open", "/disputes/case-24"]) {
      if (path !== "/") await page.goto(path);
      if (path === "/") await expect(page.getByText("Needs attention")).toBeVisible();
      if (path.includes("?")) await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("open");
      if (path.endsWith("24")) await page.getByRole("main").getByText("Case references and contact details").click();
      for (const width of [320, 360, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await checkWidth(page);
        if (width < 900) {
          expect(await page.locator(".admin-toolbar").evaluate((node) => node.clientHeight)).toBeLessThanOrEqual(64);
          if (path === "/") await expect(page.getByText("Escalated disputes")).toBeInViewport();
        }
      }
    }
    expect(errors).toEqual([]);
  });
}

for (const mobile of [false, true]) {
  test(`Keyboard access to every section on ${mobile ? "phone" : "desktop"}`, async ({ page }) => {
    const menu = page.getByRole("button", { name: "Open navigation" });
    if (mobile) {
      await page.setViewportSize({ width: 390, height: 844 });
      await menu.focus();
      await page.keyboard.press("Enter");
    }
    const nav = page.getByRole("navigation", { name: "Admin sections" });
    const home = mobile ? page.getByRole("dialog").getByRole("link", { name: "Welpco Admin home" })
      : page.getByRole("link", { name: "Welpco Admin home" });
    await home.focus();
    if (mobile) await page.keyboard.press("Tab"); // Close navigation
    for (const group of ADMIN_NAV_GROUPS) {
      for (const { label, href } of group.items) {
        await page.keyboard.press("Tab");
        const link = nav.getByRole("link", { name: label, exact: true });
        await expect(link).toBeFocused();
        await expect(link).toHaveAttribute("href", href);
        await expect(link).toBeInViewport();
      }
    }
    if (mobile) {
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
    } else {
      await page.getByRole("button", { name: "Collapse sidebar" }).click();
    }
    const trigger = page.getByRole("button", { name: "Search admin" });
    await trigger.focus();
    await page.keyboard.press("Control+k");
    const input = page.getByRole("combobox");
    await expect(input).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("option", { selected: true })).toContainText("Audit log");
    await expect(page.getByRole("option", { selected: true })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Meta+k");
    await input.fill("disputes");
    await expect(page.getByRole("option", { selected: true })).toContainText("Disputes");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/disputes");
    if (!mobile) await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  });
}

test("search identifies users and bookings before navigation and distinguishes empty and failed results", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Search admin" }).click();
  const input = page.getByRole("combobox");
  const option = page.getByRole("option");
  await input.fill("unknown@example.test");
  await expect(page.getByText(/No matches/)).toBeVisible();
  for (const query of [admin.email, admin.id]) {
    await input.fill(query);
    await expect(option).toContainText(admin.email);
    await expect(option).toContainText("User · Admin · Active");
  }
  await input.fill("#" + bookingId.slice(0, 8));
  await expect(option).toContainText("Booking · " + bookingId);
  await input.fill(bookingId);
  await expect(option).toContainText("Booking · " + bookingId);
  await expect(option).toContainText("Sam · 2026-12-20 · disputed");
  await checkWidth(page);
  await page.route("**/api/admin/users?*", (route) => route.fulfill({ status: 503, json: {} }));
  await input.fill("failure@example.test");
  await expect(page.getByText(/could not be loaded/)).toBeVisible();
  await expect(option).toHaveCount(0);
  await page.unroute("**/api/admin/users?*");
  await input.fill(admin.email);
  await option.click();
  await expect(page).toHaveURL("/users/" + admin.id);
});

test("appearance can follow the system or persist a staff preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const trigger = page.getByRole("button", { name: "Appearance" });
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/light/);
  await trigger.click();
  await page.getByRole("menuitemradio", { name: "Use system setting" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("short windows keep keyboard search results visible", async ({ page }) => {
  for (const width of [667, 1024]) {
    await page.setViewportSize({ width, height: 350 });
    const search = page.getByRole("button", { name: "Search admin" });
    await search.click();
    const options = page.getByRole("option");
    await expect(options.nth(2)).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("option", { selected: true })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();
  }
});

test("Today keeps the refresh action beside the title on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.getByText("Needs attention")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const title = await page.getByRole("heading", { name: "Today", exact: true }).boundingBox();
  const refresh = await page.getByRole("button", { name: "Refresh", exact: true }).boundingBox();
  expect(refresh!.y).toBeLessThan(title!.y + title!.height);
});
