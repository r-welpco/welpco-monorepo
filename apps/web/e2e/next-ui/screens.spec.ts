import { test, expect, type Page } from '@playwright/test';
import { loginCustomerNextUi, loginWelperNextUi } from './helpers';

/**
 * Every redesigned route renders inside the new shell with a page heading and
 * without an uncaught error, for the role it serves.
 */
const CUSTOMER_ROUTES = [
  '/dashboard',
  '/dashboard/search',
  '/dashboard/bookings',
  '/dashboard/messages',
  '/dashboard/notifications',
  '/dashboard/marketplace',
  '/dashboard/marketplace/new',
  '/dashboard/disputes',
  '/dashboard/profile',
  '/dashboard/settings',
  '/dashboard/guides',
];

const WELPER_ROUTES = [
  '/dashboard',
  '/dashboard/bookings',
  '/dashboard/messages',
  '/dashboard/notifications',
  '/dashboard/marketplace',
  '/dashboard/disputes',
  '/dashboard/profile',
  '/dashboard/settings',
  '/dashboard/share',
  '/dashboard/guides',
  '/dashboard/earnings',
  '/dashboard/setup/background-check',
  '/dashboard/setup/payout',
];

async function expectScreen(page: Page, route: string) {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
  expect(response?.status(), `${route} status`).toBeLessThan(400);
  await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first(), `${route} uses the new shell`).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15000 });
  expect(new URL(page.url()).pathname.startsWith('/dashboard')).toBe(true);
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflows, `${route} has no horizontal scroll`).toBe(false);
  expect(pageErrors, `${route} page errors`).toEqual([]);
}

test.describe('Next UI screens (customer)', () => {
  test.beforeEach(async ({ page }) => {
    await loginCustomerNextUi(page);
  });

  for (const route of CUSTOMER_ROUTES) {
    test(`renders ${route}`, async ({ page }) => {
      await expectScreen(page, route);
    });
  }
});

test.describe('Next UI screens (welper)', () => {
  test.beforeEach(async ({ page }) => {
    await loginWelperNextUi(page);
  });

  for (const route of WELPER_ROUTES) {
    test(`renders ${route}`, async ({ page }) => {
      await expectScreen(page, route);
    });
  }

  test('Welper filters and notification history survive reload', async ({ page }) => {
    await page.goto('/dashboard/marketplace');
    const eligible = page.getByRole('switch').first();
    await eligible.click();
    await expect(page).toHaveURL(/eligible=1/);
    await page.reload();
    await expect(eligible).toBeChecked();

    await page.goto('/dashboard/notifications');
    const history = page.getByRole('switch').first();
    await history.click();
    await expect(page).toHaveURL(/show=all/);
    await page.reload();
    await expect(history).toBeChecked();
  });

  test('Welper support opens from account settings', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.locator('main a[href*="tab=support"]').first().click();
    await expect(page.getByRole('button', { name: 'Contact support' })).toBeVisible();
  });

  test('checkout requires a current server total even without a promotion', async ({ page }) => {
    const id = process.env.E2E_FIXTURE_BOOKING_ID;
    expect(id).toBeTruthy();
    let fail = true;
    await page.route('**/service-receipt?*', async (route) => {
      if (fail) {
        await route.fulfill({ status: 503, json: { message: 'Quote unavailable' } });
        return;
      }
      await route.fulfill({ json: { computedTotalCents: 4139, confirmedReceipt: null } });
    });
    await page.goto(`/dashboard/bookings/${id}`);
    await page.getByRole('button', { name: 'Check out', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const confirm = dialog.getByRole('button', { name: 'Confirm receipt & charge' });
    await expect(confirm).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible();
    fail = false;
    await dialog.getByRole('button', { name: 'Retry' }).click();
    await expect(dialog).toContainText('$41.39');
    await expect(confirm).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });
});
