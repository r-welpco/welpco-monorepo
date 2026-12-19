import { expect, test, type Page } from "@playwright/test";
import { enableNextUi, loginCustomerNextUi } from "./helpers";

const welperId = "8a8a8a8a-1111-4222-8333-123456789abc";
const profilePath = `/welper/${welperId}`;
const offering = { id: "cleaning", categoryName: "Cleaning", hourlyRate: 22.5 };
const result = {
  welperId,
  name: "Jean G.",
  title: "Cleaning",
  location: "Montréal, QC",
  hourlyRate: 22.5,
  categories: ["Cleaning"],
  rating: 4.92,
  reviewCount: 12,
  verified: true,
  weeklyAvailability: { days: [true, false, true, false, true, false, false], adHocOnly: false },
};

async function mockDiscovery(page: Page, offerings = [offering], withPhoto = false) {
  await page.route("**/api/search/services**", (route) =>
    route.fulfill({ json: { items: [result], total: 1, page: 1, limit: 12 } }),
  );
  await page.route(`**/api/search/welpers/${welperId}`, (route) =>
    route.fulfill({
      json: {
        ...result,
        displayName: result.name,
        firstName: "Jean",
        averageRating: result.rating,
        completedBookingsCount: 37,
        serviceOfferings: offerings,
        portfolioPhotos: withPhoto
          ? [{ id: "one", url: "/marketing/about-community.jpg", caption: "Community" }]
          : [],
      },
    }),
  );
  await page.route(`**/api/search/welpers/${welperId}/reviews**`, (route) =>
    route.fulfill({ json: { data: [], total: 0, page: 1, limit: 5 } }),
  );
}

test.use({ viewport: { width: 360, height: 800 } });

test("a guest can read public reviews from a shared profile", async ({ page }) => {
  await enableNextUi(page);
  await mockDiscovery(page);
  await page.route(`**/api/search/welpers/${welperId}/reviews**`, (route) =>
    route.fulfill({ json: {
      data: [{ id: "r1", reviewerType: "customer", rating: 5, createdAt: "2026-05-01", comment: "Very punctual" }],
      total: 1, page: 1, limit: 5,
    } }),
  );
  await page.goto(profilePath + "?src=qr-story");
  await expect(page.locator('.nx-public-actions a[href="#work-photos"]')).toBeHidden();
  await page.locator('.nx-public-actions a[href="#reviews"]').click();
  await expect(page.getByText("Very punctual")).toBeInViewport();
});

test("public search focuses results and preserves guest booking destinations", async ({ page }) => {
  await enableNextUi(page);
  await mockDiscovery(page);
  await page.goto("/search");
  const postal = page.getByRole("textbox", { name: "Postal code" });
  await postal.fill("H2X 1Y4");
  await postal.press("Enter");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("1 Welper serving H2X 1Y4");
  await expect(heading).toBeFocused();
  const view = page.getByRole("button", { name: /View Jean/ });
  await expect(view).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("banner").getByText("Sign in")).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent("/search?postalCode=H2X+1Y4")}`,
  );
  await view.click();
  await expect(page).toHaveURL(profilePath);
  await expect(heading).toHaveText(result.name);
  await expect(page.getByRole("group", { name: "4.9 out of 5 stars from 12 reviews" })).toBeVisible();
  const next = `/dashboard/booking/new?welperId=${welperId}&offeringId=${offering.id}`;
  const link = await page.getByRole("link", { name: "Sign in to book" }).first().getAttribute("href");
  const login = new URL(link!, page.url());
  expect(login.pathname).toBe("/login");
  expect(login.searchParams.get("next")).toMatch(new RegExp("^" + next.replace("?", "\\?") + "&searchRef=[a-z0-9-]+$"));
  await page.getByRole("button", { name: "Back to search" }).click();
  await expect(page).toHaveURL(/\/search\?postalCode=H2X\+1Y4/);
  await expect(view).toBeVisible();
});

test("booking keeps the requested window and returns to the same search result", async ({ page }) => {
  await loginCustomerNextUi(page);
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() + 8 - monday.getUTCDay());
  const date = monday.toISOString().slice(0, 10);
  const params = new URLSearchParams({ postalCode: "H2X 1Y4", date, startTime: "09:00", endTime: "11:00" });
  const path = "/dashboard/search?" + params;
  await page.goto(path);
  const card = page.locator("article.nx-search-card").first();
  await expect(card).toBeVisible();
  const id = await card.getAttribute("id");
  const heading = await page.getByRole("heading", { level: 1 }).innerText();
  await card.locator(".nx-search-card-side").getByRole("button", { name: /^Book / }).click();
  await expect(page.locator("#booking-date")).toHaveValue(date);
  await expect(page.locator("input[type=time]").first()).toHaveValue("09:00");
  await expect(page.locator("#booking-end")).toHaveValue("11:00");
  expect(page.url()).not.toContain("postalCode");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByText("From your search", { exact: false }).last()).toBeVisible();
  await expect(page.locator(".nx-bn-area-warning")).toContainText("H2X 1Y4");
  await page.getByText("Back to search", { exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  await expect(page.locator(`#${id} [data-view-profile]`)).toBeFocused();
});

test("a guest can pick the second type before sign-in", async ({ page }) => {
  await enableNextUi(page);
  const service = { ...offering, subcategories: [{ id: "c1", name: "Cleaning" }, { id: "c2", name: "Organizing" }] };
  await mockDiscovery(page, [service]);
  await page.goto(profilePath);
  await page.getByRole("link", { name: "Choose a service" }).click();
  await page.getByRole("button", { name: "Book Organizing" }).click();
  await page.waitForURL("**/login?next=*");
  const next = new URL(page.url()).searchParams.get("next")!;
  expect(new URL(next, page.url()).searchParams.get("typeId")).toBe("c2");
});

test("mobile results keep the first rate and actions above bottom navigation", async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/search?postalCode=H2X+1Y4");
  const price = page.locator("article .nx-search-card-side").first();
  await expect(price).toBeVisible();
  const nav = await page.locator(".nx-mobile-nav:visible").first().boundingBox();
  expect(await price.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(nav!.y);
  await page.getByRole("button", { name: "Edit search" }).click();
  await expect(page.getByRole("textbox", { name: "Postal code" })).toBeFocused();
});

test("profile photos open as a dialog and return focus to the thumbnail", async ({ page }) => {
  await enableNextUi(page);
  await mockDiscovery(page, [offering, { ...offering, id: "second" }], true);
  await page.goto(profilePath);
  await expect(page.getByRole("link", { name: "Choose a service" })).toHaveAttribute("href", "#services");
  await expect(page.locator("#services button")).toHaveCount(2);
  const photo = page.getByRole("button", { name: /View photo: Community/ });
  await photo.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img", { name: "Community" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(photo).toBeFocused();
});

test("empty and invalid postal searches give a visible response", async ({ page }) => {
  await enableNextUi(page);
  await page.route("**/api/search/services**", (route) =>
    route.fulfill({ json: { items: [], total: 0, page: 1, limit: 12 } }),
  );
  await page.goto("/search?postalCode=H2X%201Y4");
  await expect(page.getByText("No Welpers found")).toBeInViewport();
  await page.route("**/api/search/services**", (route) =>
    route.fulfill({ status: 400, json: { statusCode: 400, message: "Invalid postal code" } }),
  );
  await page.goto("/search?postalCode=INVALID");
  await expect(page.getByRole("alert").filter({ hasText: "postal code" })).toBeInViewport();
  await expect(page.getByRole("textbox", { name: "Postal code" })).toHaveAttribute("aria-invalid", "true");
});

test("classic discovery is retained when the switch is off", async ({ page }) => {
  await page.context().addCookies([{ name: "welpco_ui", value: "classic", domain: "localhost", path: "/" }]);
  await mockDiscovery(page);
  await page.goto("/search");
  await expect(page.getByRole("heading", { name: "Find local Welpers" }).first()).toBeVisible();
  await expect(page.locator(".nx-discovery")).toHaveCount(0);
  await page.goto(profilePath);
  await expect(page.getByText(result.name).first()).toBeVisible();
  await expect(page.locator(".nx-discovery")).toHaveCount(0);
});

test("French verification labels fit on narrow results and profiles without services", async ({ page }) => {
  await enableNextUi(page);
  await mockDiscovery(page, []);
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", domain: "localhost", path: "/" }]);
  for (const path of ["/search?postalCode=H2X%201Y4", profilePath]) {
    await page.goto(path);
    const badge = page.locator(".nx-badge-green").first();
    await expect(badge).toContainText("Vérification des antécédents");
    await expect(badge).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(360);
    expect(await badge.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(344);
  }
  await expect(page.locator("#services a")).toHaveAttribute("href", "/search");
});

test("a French visitor is not switched to English by an unprefixed page", async ({ page }) => {
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", domain: "localhost", path: "/" }]);
  // A background link prefetch of these pages used to answer with the English cookie.
  for (const path of ["/", "/about", "/register"]) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers().location, "http://localhost").pathname).toBe(`/fr${path === "/" ? "" : path}`);
    expect(response.headers()["set-cookie"] ?? "").not.toContain("NEXT_LOCALE=en");
  }
});

for (const path of ["/", "/about"]) {
  test(`mobile navigation traps and restores keyboard focus on ${path}`, async ({ page }) => {
    await page.goto(path);
    const trigger = page.getByRole("button", { name: "Open menu" });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(i < 2 ? "Shift+Tab" : "Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });
}

test("a failed inbox read can be retried and the selected visit opens its own booking", async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  let unavailable = true;
  await page.route("**/api/chat/conversations*", route => unavailable
    ? route.fulfill({ status: 503, json: { message: "Internal fixture error" } })
    : route.continue());
  await page.goto("/dashboard/messages");
  await expect(page.getByText(/couldn't load your inbox/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Internal fixture error")).toHaveCount(0);
  unavailable = false;
  await page.getByRole("button", { name: "Try again" }).click();
  const row = page.locator(".nx-messages-row").first();
  await expect(row.locator(".nx-messages-name")).toBeVisible();
  const path = await row.getAttribute("href");
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(path!);
  await page.getByRole("link", { name: "View booking details" }).click();
  await expect(page).toHaveURL(path!.replace("/messages/", "/bookings/"));
});

test("the message composer clears bottom navigation on phones and tablets", async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.goto("/dashboard/messages");
  await page.locator('a[href^="/dashboard/messages/"]').first().click();
  const composer = page.locator(".nx-messages-composer-line");
  const navigation = page.locator(".nx-mobile-nav:visible");
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(composer).toBeVisible();
    await expect(navigation).toBeVisible();
    await expect
      .poll(async () => {
        const bottom = await composer.evaluate((el) => el.getBoundingClientRect().bottom);
        return (await navigation.evaluate((el) => el.getBoundingClientRect().top)) - bottom;
      })
      .toBeGreaterThan(0);
  }
});

/** The raster baselines are platform-specific. Layout assertions run on every platform. */
for (const [width, locale, scheme] of [
  [320, "fr", "dark"],
  [768, "en", "light"],
  [1440, "fr", "light"],
] as const) {
  test(`discovery layout at ${width}px in ${locale} (${scheme})`, async ({ page }) => {
    await enableNextUi(page);
    await mockDiscovery(page, [offering], true);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.context().addCookies([{ name: "NEXT_LOCALE", value: locale, domain: "localhost", path: "/" }]);
    await page.addInitScript((themeMode) => {
      localStorage.setItem("welpco-personalization", JSON.stringify({ version: 1, themeMode }));
    }, scheme);

    for (const [path, selector, label] of [
      ["/search?postalCode=H2X%201Y4", "article.nx-search-card", "result"],
      [profilePath, ".nx-public-intro", "profile"],
    ] as const) {
      await page.goto(path);
      const panel = page.locator(selector);
      await expect(panel).toContainText(result.name);
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      if (process.env.WELPCO_VISUAL === "1") {
        await page.addStyleTag({ content: "nextjs-portal, .tsqd-parent-container { display: none !important }" });
        await expect(panel).toHaveScreenshot(`${label}-${width}-${locale}-${scheme}.png`, {
          animations: "disabled",
          maxDiffPixelRatio: 0.002,
        });
      }
    }
  });
}

test("alerts gain visit details when the inbox loads late and retain distinct send times", async ({ page }) => {
  await loginCustomerNextUi(page);
  const bookingId = "visit-1";
  const items = ["08", "00"].map((minute) => ({
    id: `alert-${minute}`,
    category: "message",
    title: "New message",
    body: "I've arrived.",
    createdAt: `2026-12-05T12:${minute}:00Z`,
    metadata: { bookingId },
    isRead: false,
  }));
  await page.route("**/api/notifications?*", route =>
    route.fulfill({ json: { items, total: 2, page: 1, limit: 50 } }));
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/chat/conversations*", async route => {
    await ready;
    await route.fulfill({ json: [{
      bookingId: "other-visit",
      bookings: [{ bookingId, scheduledDate: "2026-12-16", scheduledStartTime: "09:00:00", offeringLabel: "Dog walks", status: "in_progress", open: true }],
      otherPartyDisplayName: "Jean G.",
      scheduledDate: "2026-12-16",
      scheduledStartTime: "09:00:00",
      offeringLabel: "Different visit",
      status: "in_progress",
      myRole: "customer",
    }] });
  });
  try {
    await page.goto("/dashboard/notifications");
    await expect(page.getByText("I've arrived.", { exact: true })).toHaveCount(2);
  } finally {
    release();
  }
  const list = page.locator(".nx-notifications-items");
  await expect(list.locator(".nx-notifications-context")).toHaveText([/Jean G.*Dog walks/, /Jean G.*Dog walks/]);
  await expect(list.locator("time")).toHaveText([/:08/, /:00/]);
});

test("all booking filters fit on a narrow French phone", async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", domain: "localhost", path: "/" }]);
  await page.goto("/dashboard/bookings");
  const filters = page.locator(".nx-bookings-filters button");
  await expect(filters).toHaveText([/Ouvertes .*\d/, /Passées .*\d/, /Annulées .*\d/]);
  for (const button of await filters.all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
});
