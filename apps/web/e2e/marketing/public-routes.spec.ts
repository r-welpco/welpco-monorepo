import { expect, test } from "@playwright/test";

/**
 * The proxy answers 404 for addresses no route serves. These checks keep its
 * list of known top-level routes honest in both directions.
 */
test.describe("Public routes", () => {
  test("an unknown address is a real 404 with the site's page", async ({ page }) => {
    const response = await page.goto("/definitely-not-a-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
  });

  test("a missing blog post is a real 404 in both languages", async ({ request }) => {
    expect((await request.get("/blog/no-such-post")).status()).toBe(404);
    expect((await request.get("/fr/blog/no-such-post")).status()).toBe(404);
  });

  for (const path of [
    "/",
    "/fr",
    "/about",
    "/fr/how-it-works",
    "/faq",
    "/contact",
    "/guides/customer",
    "/legal/terms",
    "/blog",
    "/fr/blog",
    "/blog/report-a-problem",
    "/fr/blog/report-a-problem",
    "/login",
    "/register",
    "/forgot-password",
    "/search",
    "/robots.txt",
    "/sitemap.xml",
    "/og/og-image.png",
  ]) {
    test(`${path} is served`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
    });
  }

  test("short legal addresses lead to the legal pages", async ({ page }) => {
    await page.goto("/terms");
    await expect(page).toHaveURL(/\/legal\/terms$/);
    await page.goto("/privacy");
    await expect(page).toHaveURL(/\/legal\/privacy$/);
  });

  test("the French blog is in French and names its English version", async ({ page }) => {
    await page.goto("/fr/blog/report-a-problem");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Signaler un problème");
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      "href",
      /\/blog\/report-a-problem$/,
    );
  });
});
