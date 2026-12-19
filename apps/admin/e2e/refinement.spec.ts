import { expect, test, type Page } from "@playwright/test";
import { admin, bookingId, customerId, setupAdmin, work } from "./admin-fixture";

setupAdmin();

async function enterAccount(page: Page) {
  await page.goto("/users/new");
  await page.getByLabel("Staff email").fill("Sam@Example.test");
  await page.getByLabel("Password", { exact: true }).fill("Example!123");
  await page.getByLabel("Confirm password").fill("Example!123");
  await page.getByRole("button", { name: "Review access" }).click();
  await expect(page.getByRole("heading", { name: "Review access" })).toBeFocused();
}

for (const width of [1366, 390]) {
  test("review administrator access and resolve an uncertain save at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const writes: string[] = [];
    await page.route("**/api/admin/users", route => {
      writes.push(route.request().postDataJSON().email);
      return route.abort();
    });
    await enterAccount(page);
    await expect(page.getByText("sam@example.test")).toBeVisible();
    await expect(page.getByText("Example!123")).toHaveCount(0);
    await page.getByRole("button", { name: "Edit details" }).click();
    await expect(page.getByLabel("Staff email")).toHaveValue("Sam@Example.test");
    await page.getByRole("button", { name: "Review access" }).click();
    expect(writes).toEqual([]);
    await page.getByRole("button", { name: "Create admin account" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("your own password");
    expect(writes).toEqual([]);
    await page.getByLabel("Your password").fill("Actor!123");
    await page.getByRole("button", { name: "Create admin account" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("couldn’t confirm creation");
    expect(writes).toEqual(["sam@example.test"]);
    await expect(page.getByRole("button", { name: "Create admin account" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Check Users" })).toHaveAttribute("href", "/users?search=sam%40example.test");
  });

  test("stay oriented across repeated filer links and long lists at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const list = "/disputes?status=open&page=2";
    await page.goto(list);
    const filer = page.getByRole("link", { name: /Filed by/ }).nth(16);
    await filer.click();
    await expect(page).toHaveURL("/users/" + customerId);
    await expect(page).toHaveTitle("User #" + customerId.slice(0, 8) + " · Welpco Admin");
    await page.getByRole("link", { name: "← Disputes" }).click();
    await expect(page).toHaveURL(list);
    await expect(filer).toBeFocused();
    await expect(filer).toBeInViewport();
    await page.getByRole("button", { name: /Back to top/ }).click();
    await expect(page.getByRole("main")).toBeFocused();
    await expect(page.getByRole("heading", { name: "Disputes" })).toBeInViewport();
  });
}

test("search scopes avoid unrelated requests and recover without retyping", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let lookups = 0;
  await page.route("**/api/admin/users?*", route => {
    lookups++;
    if (lookups === 1) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  await page.keyboard.press("Control+k");
  const modal = page.getByRole("dialog");
  const field = modal.getByRole("combobox");
  await modal.getByRole("button", { name: "Bookings" }).click();
  await field.fill(bookingId);
  await expect(modal.getByRole("option")).toContainText("Booking · " + bookingId);
  expect(lookups).toBe(0);
  await field.fill(admin.email);
  await modal.getByRole("button", { name: "Users" }).click();
  await modal.getByRole("button", { name: "Retry" }).click();
  await expect(field).toHaveValue(admin.email);
  await expect(modal.getByRole("option")).toContainText(admin.email);
  await field.fill("example");
  await expect(modal.getByRole("status")).toHaveText("Showing 6 of 26 results");
  await modal.getByRole("option", { name: /See all matching users/ }).click();
  await expect(page).toHaveURL("/users?search=example");
});

test("a pasted internal link searches by ID without forwarding its query string", async ({ page }) => {
  await page.keyboard.press("Control+k");
  const field = page.getByRole("combobox");
  await field.evaluate((input, id) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text", location.origin + "/bookings/" + id + "?from=queue");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, bookingId);
  await expect(field).toHaveValue(bookingId);
  await expect(page.getByRole("option")).toContainText(bookingId);
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Booking #" + bookingId.slice(0, 8) + " · Welpco Admin");
});

test("expired users list hides creation and export until sign-in", async ({ page }) => {
  work.expired = true;
  await page.goto("/users");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("session expired");
  await expect(page.getByText("Create admin", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Export CSV")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL("/login");
});

test.describe("outside Ontario", () => {
  test.use({ timezoneId: "America/Vancouver" });
  test("Toronto-labelled times remain consistent with the promo editor", async ({ page }) => {
    await page.goto("/audit-logs");
    await expect(page.locator("main time").first()).toContainText("10:00");
    await expect(page.locator("main time").first()).toHaveAttribute("title", /America\/Toronto/);
    await page.goto("/promo-codes");
    await expect(page.locator("main time").first()).toHaveAttribute("title", /America\/Toronto/);
  });
});

test("cancel an export without a partial download and retry with 2,500 rows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/users?status=Active");
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let pause = true;
  const offsets: number[] = [];
  const saved: string[] = [];
  page.on("download", item => saved.push(item.suggestedFilename()));
  await page.route("**/api/admin/users?*", async route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("status")).toBe("Active");
    const offset = Number(params.get("offset"));
    offsets.push(offset);
    if (offset === 100 && pause) await hold;
    const users = Array.from({ length: 100 }, (_, index) => ({ id: index + offset }));
    return route.fulfill({ json: { total: 2500, users } });
  });
  await page.getByRole("button", { name: "Export CSV" }).click();
  await expect(page.getByText("100 rows prepared")).toBeVisible();
  await page.getByRole("button", { name: "Cancel export" }).click();
  await expect(page.getByText("Export cancelled.")).toBeVisible();
  pause = false;
  release();
  expect(saved).toHaveLength(0);
  offsets.length = 0;
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const stream = await (await downloaded).createReadStream();
  let csv = "";
  for await (const part of stream) csv += part.toString();
  expect(offsets).toEqual(Array.from({ length: 25 }, (_, i) => i * 100));
  expect(csv.split("\r\n")).toHaveLength(2501);
  expect(csv.endsWith("2499")).toBe(true);
  expect(saved).toHaveLength(1);
});

test("unavailable record returns to the same search", async ({ page }) => {
  const query = "/users?search=a3";
  await page.goto(query);
  const link = page.getByRole("link", { name: "View", exact: true }).first();
  await link.click();
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "← Users" }).click();
  await expect(page).toHaveURL(query);
  await expect(link).toBeFocused();
});

test("closing search aborts the outstanding lookup and clears the input", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const path = "**/api/admin/users?*";
  await page.route(path, async route => {
    await held;
    await route.fulfill({ json: { total: 1, users: [admin] } });
  });
  await page.keyboard.press("Control+k");
  const field = page.getByRole("combobox");
  const requested = page.waitForRequest(path);
  const cancelled = page.waitForEvent("requestfailed", r => r.url().includes("/api/admin/users?"));
  await field.fill(admin.email);
  await requested;
  await page.keyboard.press("Escape");
  try {
    await cancelled;
    await page.keyboard.press("Control+k");
    await expect(field).toHaveValue("");
    await expect(page.getByRole("option").first()).toContainText("Dashboard");
  } finally {
    release();
  }
});

test("weak credentials stay in the editor and a confirmed submission creates once", async ({ page }) => {
  await page.goto("/users/new");
  let sent = 0;
  await page.route("**/api/admin/users", route => {
    sent++;
    return route.fulfill({ status: 201, json: admin });
  });
  await page.getByLabel("Staff email").fill(admin.email);
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByLabel("Confirm password").fill("password");
  await page.getByRole("button", { name: "Review access" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("password requirements");
  await page.getByLabel("Password", { exact: true }).fill("Example!123");
  await page.getByLabel("Confirm password").fill("Example!123");
  await page.getByRole("button", { name: "Review access" }).click();
  expect(sent).toBe(0);
  await page.getByLabel("Your password").fill("Actor!123");
  await page.getByRole("button", { name: "Create admin account" }).click();
  await expect(page).toHaveURL("/users/" + admin.id);
  expect(sent).toBe(1);
});
