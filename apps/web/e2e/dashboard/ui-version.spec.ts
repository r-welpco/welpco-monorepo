import { test, expect } from '@playwright/test';
import { loginAndNavigateToDashboard } from '../helpers/test-helpers';

/** The redesign is opt-in: without the switch nothing changes. */
test.describe('UI version switch (classic default)', () => {
  test('classic dashboard is served when the switch is off', async ({ page }) => {
    await loginAndNavigateToDashboard(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /welcome back/i })).toBeVisible();
    await expect(page.locator('[data-ui="next"]')).toHaveCount(0);
  });

  test('the internal prefix redirects to the classic URL', async ({ page }) => {
    await loginAndNavigateToDashboard(page);
    await page.goto('/next-ui/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('[data-ui="next"]')).toHaveCount(0);
  });

  test('Settings can turn the redesign on and off again', async ({ page }) => {
    await loginAndNavigateToDashboard(page);
    await page.goto('/dashboard/settings?tab=appearance', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Try the new design' }).click();
    await page.waitForURL(/\/dashboard$/);
    // While the page streams in, a second hidden copy exists for a moment.
    await expect(page.locator('[data-ui="next"]').first()).toBeVisible();

    await page.goto('/dashboard/settings?tab=appearance', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Back to the previous design' }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(page.locator('[data-ui="next"]')).toHaveCount(0);
  });
});
