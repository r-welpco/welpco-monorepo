import { expect, test, type Page } from '@playwright/test';
import { loginCustomerNextUi } from './helpers';

async function expectVisibleHeading(page: Page) {
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  const header = await page.locator('.nx-header:visible').boundingBox();
  expect(header).not.toBeNull();
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
}

test('payment tab stays visible on direct entry, keyboard navigation and resize', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.context().addCookies([{ name: 'NEXT_LOCALE', value: 'fr', domain: 'localhost', path: '/' }]);
  await page.goto('/dashboard/settings?tab=payment');
  const active = page.getByRole('tab', { selected: true });
  await expect(active).toHaveText('Paiement');
  for (const width of [320, 768, 390]) {
    await page.setViewportSize({ width, height: 800 });
    // The horizontal scroll offset rounds to a whole CSS pixel.
    await expect(active).toBeInViewport({ ratio: 0.99 });
    await active.press('ArrowLeft');
    await expect(active).toBeFocused();
    await expect(active).toBeInViewport({ ratio: 0.99 });
    await active.press('ArrowRight');
    await expect(active).toHaveText('Paiement');
    await expect(active).toBeInViewport({ ratio: 0.99 });
  }
});

test('job details start at the heading after a long category list', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/dashboard/marketplace/new');
  await page.getByRole('button', { name: 'Pet Care', exact: true }).click();
  await page.getByRole('button', { name: 'Dog Walks', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText(/Step 2 of 2/)).toBeVisible();
  await expectVisibleHeading(page);
});

test('a simulated request returns focus above the summary and below the header', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Exercise the in-place replacement without creating a booking.
  await page.route('**/api/bookings', route => route.request().method() === 'POST'
    ? route.fulfill({ json: { id: 'layout-only' } })
    : route.continue());
  await page.goto('/dashboard/booking/new?welperId=bb27a694-b493-4fc1-a651-4f21f1521b7a');
  await page.getByPlaceholder('Enter number').fill('1');
  await page.getByPlaceholder('e.g. small, medium, large').fill('Medium');
  // Any open day will do: the availability specs change this welper's week while this runs.
  await page.locator('.nx-when-day:enabled').last().click();
  await page.locator('.nx-when-row').first().locator('button:enabled').first().click();
  await page.locator('.nx-when-row').last().locator('button:enabled').nth(1).click();
  await page.locator('a[href="#booking-summary"]').click();
  await page.getByRole('button', { name: 'Request booking', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();
  await expectVisibleHeading(page);
});
