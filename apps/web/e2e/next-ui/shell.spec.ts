import { test, expect } from '@playwright/test';
import { loginCustomerNextUi, loginWelperNextUi } from './helpers';

/**
 * Redesigned dashboard (the `welpco_ui=next` cookie is set after sign-in).
 * These tests cover the frame: the switch, the rewrite and the navigation.
 */
test.describe('Next UI shell', () => {
  test('customer gets the redesigned shell on /dashboard', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    const nav = page.getByRole('navigation', { name: 'Main' }).first();
    for (const label of ['Home', 'Find help', 'Job posts', 'Bookings', 'Messages']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('welper gets the welper navigation', async ({ page }) => {
    await loginWelperNextUi(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('[data-ui="next"][data-role="welper"]').filter({ visible: true }).first()).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Main' }).first();
    for (const label of ['Today', 'My jobs', 'Find jobs', 'Messages', 'Earnings']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
  });

  test('the internal route prefix is never shown', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/next-ui/dashboard/bookings', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/dashboard\/bookings$/);
    // History navigation can keep the previous page mounted but hidden.
    await expect(
      page.locator('[data-ui="next"]').filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test('navigation, back and forward stay inside the redesign', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Main' }).first();

    await nav.getByRole('link', { name: 'Bookings', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/bookings$/);
    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Bookings', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/dashboard\/bookings$/);
    // History navigation can keep the previous page mounted but hidden.
    await expect(
      page.locator('[data-ui="next"]').filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test('account menu reaches profile and settings', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    // The first click can land before the menu is interactive, so retry it.
    const settingsItem = page.getByRole('menuitem', { name: 'Settings' });
    await expect(async () => {
      if (!(await settingsItem.isVisible())) {
        await page.getByRole('button', { name: 'Account menu' }).click();
      }
      await expect(settingsItem).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20000 });
    await settingsItem.click();
    await expect(page).toHaveURL(/\/dashboard\/settings/);
    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/dashboard\/profile/);
  });

  test('the bell opens notifications', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: /^Notifications/ }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/notifications$/);
    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();
  });

  test('French shell follows the locale cookie', async ({ page, context }) => {
    await loginCustomerNextUi(page);
    await context.addCookies([
      { name: 'NEXT_LOCALE', value: 'fr', domain: 'localhost', path: '/' },
    ]);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Principal' }).first();
    await expect(nav.getByRole('link', { name: 'Réservations', exact: true })).toBeVisible();
  });

  test('switching back in Settings returns the classic dashboard', async ({ page }) => {
    await loginCustomerNextUi(page);
    await page.goto('/dashboard/settings?tab=appearance', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Back to the previous design' }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(page.locator('[data-ui="next"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  });
});
