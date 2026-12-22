import { expect, test } from '@playwright/test';
import { loginCustomerNextUi, loginWelperNextUi } from './helpers';

const check = {
  required: true,
  pricing: { listPriceCents: 4520, promoPriceCents: 4520, promoEnabled: false, chargePriceCents: 4520, currency: 'cad' },
  paymentStatus: null, certnStatus: null, certnApplicantUrl: null, failureReason: null,
  backgroundCheckStatus: 'passed', signupStepComplete: true,
};

test('an approved background check asks for no payment', async ({ page }) => {
  await loginWelperNextUi(page);
  await page.route('**/api/verification/background-check/status', route => route.fulfill({ json: check }));
  await page.goto('/dashboard/setup/background-check');
  await expect(page.getByText('There is nothing to pay.')).toBeVisible();
  await expect(page.getByRole('button', { name: /pay/i })).toHaveCount(0);
  await expect(page.getByText('$45.20')).toHaveCount(0);
});

test('no payment is offered while the background check status is unknown', async ({ page }) => {
  await loginWelperNextUi(page);
  await page.route('**/api/verification/background-check/status', route =>
    route.fulfill({ status: 503, json: { message: 'connect ECONNREFUSED' } }));
  await page.goto('/dashboard/setup/background-check');
  await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: /pay/i })).toHaveCount(0);
  await expect(page.getByText('ECONNREFUSED')).toHaveCount(0);
});

test('a request whose start has passed can only be declined', async ({ page }) => {
  await loginWelperNextUi(page);
  const id = process.env.E2E_FIXTURE_BOOKING_ID;
  expect(id).toBeTruthy();
  await page.route(`**/api/bookings/${id}`, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: {
      ...(await response.json()), status: 'pending', scheduledDate: '2026-01-05',
      scheduledStartTime: '09:00', scheduledEndTime: '11:00', availableActions: ['accept', 'decline'],
    } });
  });
  await page.goto(`/dashboard/bookings/${id}`);
  await expect(page.getByText('It’s too late to accept')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Accept/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Decline/ }).first()).toBeVisible();
});

test('a booking that does not exist says so without offering a retry', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.goto('/dashboard/bookings/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('It doesn’t exist, or it belongs to another account.')).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('a dropped connection is explained in plain words', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.route('**/api/bookings?*', route => route.abort());
  await page.goto('/dashboard/bookings');
  await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/failed to fetch/i)).toHaveCount(0);
});

test('search never flashes the email step at a verified customer', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.innerText.includes('Verify your email')) document.documentElement.dataset.flashed = '1';
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/dashboard/search');
  await expect(page.locator('main form').first()).toBeVisible({ timeout: 20000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-flashed', '1');
});

test('page titles follow the page, the role and the language', async ({ page }) => {
  await loginWelperNextUi(page);
  await page.goto('/dashboard/bookings');
  await expect(page).toHaveTitle('My jobs | Welpco');
  await page.context().addCookies([{ name: 'NEXT_LOCALE', value: 'fr', domain: 'localhost', path: '/' }]);
  await page.goto('/dashboard/earnings');
  await expect(page).toHaveTitle(/^(?!Earnings).+ \| Welpco$/);
});
