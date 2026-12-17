import { expect, test } from "@playwright/test";

test("submitting a postal code immediately after a service keeps both filters", async ({ page }) => {
  await page.route("**/api/search/categories**", route => route.fulfill({
    json: [
      { id: "care", name: "Care", parentId: null },
      { id: "baby", name: "Babysitter", parentId: "care" },
      { id: "elder", name: "Elderly Care", parentId: "care" },
    ],
  }));
  await page.route("**/api/search/services**", route => route.fulfill({
    json: { items: [], total: 0, page: 1, limit: 12 },
  }));
  await page.goto("/search?categoryId=care");
  const postal = page.getByPlaceholder(/H2X/);
  await postal.fill("G1R 4P5");
  const request = page.waitForRequest("**/api/search/services**");
  await page.getByRole("button", { name: /^(Babysitter|Gardienne \/ gardien)$/ }).click();
  await postal.press("Enter");
  const params = new URL((await request).url()).searchParams;
  expect(params.get("categoryId")).toBe("baby");
  expect(params.get("postalCode")?.replace(/ /g, "")).toBe("G1R4P5");
  await page.goBack();
  await expect(page).toHaveURL(/categoryId=baby$/);
});
