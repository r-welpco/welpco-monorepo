import { expect, test } from "@playwright/test";
import { admin, login, setupAdminApi } from "./admin-fixture";

setupAdminApi();
test.afterEach(() => { login.status = 200; });

for (const width of [1366, 390]) {
  test("sign-in separates API failures, throttling and rejected credentials at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/login");
    const email = page.getByLabel("Email address");
    await email.fill(admin.email);
    await page.getByLabel("Password", { exact: true }).fill("local-test-only");
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    const alert = page.getByRole("main").getByRole("alert");
    for (const [status, expected] of [
      [500, "temporarily unavailable"],
      [429, "Too many sign-in attempts"],
      [401, "Check your email and password"],
      [503, "temporarily unavailable"],
    ] as const) {
      login.status = status;
      await submit.click();
      await expect(alert).toContainText(expected);
      await expect(alert).not.toContainText("Private backend details");
      await expect(email).toHaveValue(admin.email);
      await expect(page).toHaveURL("/login");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    login.status = 200;
    await submit.click();
    await expect(page.getByText("Needs attention")).toBeVisible();
  });
}
