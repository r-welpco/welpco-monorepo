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

test('empty bookings follow dark mode and reduced motion on a narrow phone', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('welpco-personalization', JSON.stringify({ version: 1, themeMode: 'dark' }));
  });
  await page.route('**/api/bookings?*', route => route.fulfill({
    json: { data: [], page: 1, totalPages: 1, total: 0 },
  }));
  await page.goto('/dashboard/bookings');
  await expect(page.locator('.radix-themes.dark > .nx-root')).toBeVisible();
  const scene = page.locator('.nx-scene[data-art="bookings"]');
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute('aria-hidden', 'true');
  await expect(scene).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.nx-empty a')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: /^Past/ }).click();
  await expect(page.locator('.nx-scene[data-art="history"]')).toBeVisible();
});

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

async function reviewDogWalk(page: Page) {
  await page.goto('/dashboard/booking/new?welperId=bb27a694-b493-4fc1-a651-4f21f1521b7a');
  await page.getByPlaceholder('Enter number').fill('1');
  await page.getByPlaceholder('e.g. small, medium, large').fill('Medium');
  await page.getByRole('button', { name: 'Choose a time' }).click();
  await page.getByText('Enter another date or exact times').click();
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page.locator('#booking-date').fill(date);
  const start = page.locator('input[type=time]').first();
  const end = page.locator('#booking-end');
  await start.fill('09:00');
  await end.fill('11:00');
  await expect(end).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  const review = page.getByRole('button', { name: 'Review', exact: true });
  await review.click();
  return { start, end, review };
}

test('review keeps payment details above notes and recovers a failed card lookup', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let failed = true;
  await page.route('**/api/payments/payment-methods*', route => failed
    ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
    : route.continue());
  await reviewDogWalk(page);
  const request = page.getByRole('button', { name: 'Request booking', exact: true });
  const retry = page.getByRole('button', { name: 'Try loading your card again' });
  await expect(retry).toBeVisible({ timeout: 15000 });
  await expect(request).toBeDisabled();
  failed = false;
  await retry.click();
  await expect(request).toBeEnabled();
  const ready = page.locator('.nx-bn-ready');
  await expect(ready).toContainText('Service address');
  await expect(ready).toContainText('ending in');
  await expect(page.locator('.nx-bn-total')).toContainText('$45.00');
  await expect(page.locator('.nx-bn-hold')).toContainText('$22.50 + tax');
  const bottom = await ready.evaluate(el => el.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThan(await page.locator('.nx-bn-request').evaluate(el => el.getBoundingClientRect().top));
  expect(bottom).toBeLessThan(await page.locator('#booking-notes').evaluate(el => el.getBoundingClientRect().top));
});

test('a simulated request returns focus above the summary and below the header', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  await page.route('**/api/bookings', route => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 409, json: { message: 'Please choose another time.' } })
      : route.fulfill({ json: { id: 'layout-only' } });
  });
  const { start, end, review } = await reviewDogWalk(page);
  await page.locator('#booking-notes').fill('Quiet entry');
  const request = page.getByRole('button', { name: 'Request booking', exact: true });
  await request.click();
  await expect(page.locator('#booking-failure')).toBeFocused();
  await page.getByRole('button', { name: 'Edit time' }).click();
  await end.fill('12:00');
  await start.fill('10:00');
  await review.click();
  await expect(page.locator('.nx-bn-check')).toContainText('Medium');
  await expect(page.locator('#booking-notes')).toHaveValue('Quiet entry');
  await request.click();
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();
  await expectVisibleHeading(page);
});

test('account keeps help visible and support retains a draft through validation and a failed send', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/dashboard/settings');
  for (const tab of await page.getByRole('tab').all()) {
    await expect(tab).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeHidden();
  const help = page.getByRole('link', { name: /Help & support/ });
  await expect(help).toBeInViewport();
  await help.click();
  await page.getByRole('button', { name: 'Contact support' }).click();
  const subject = page.getByLabel('Short summary');
  const send = page.getByRole('button', { name: 'Send request' });
  await subject.fill('  Hi  ');
  await send.click();
  await expect(subject).toBeFocused();
  await expect(subject).toHaveAttribute('aria-invalid', 'true');
  await subject.fill('Question about a receipt');
  const details = page.getByLabel('Details (optional)');
  await details.fill('Can you help me locate it?');
  await page.route('**/api/support-tickets', route => route.fulfill({ status: 503, json: {} }));
  await send.click();
  await expect(page.getByText(/couldn’t send your request/)).toBeVisible();
  await expect(details).toHaveValue('Can you help me locate it?');
  await expect(subject).toHaveValue('Question about a receipt');
  await expect(send).toBeEnabled();
});

test('customer history distinguishes a receipt from the booking estimate on desktop and mobile', async ({ page }) => {
  await loginCustomerNextUi(page);
  const visit = {
    status: 'completed', scheduledDate: '2026-12-01', scheduledStartTime: '10:00',
    scheduledEndTime: '12:00', durationMinutes: 120, totalPrice: 36,
    offeringLabel: 'Pet Care · Dog Walks', welperDisplayName: 'Jane D.',
  };
  await page.route('**/api/bookings?*', route => {
    if (new URL(route.request().url()).searchParams.get('group') !== 'past') return route.continue();
    return route.fulfill({ json: {
      data: [{ ...visit, id: 'paid', receiptTotalCents: 2070 }, { ...visit, id: 'estimated' }],
      page: 1, totalPages: 1, total: 2,
    } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard/bookings');
  await page.getByRole('button', { name: /^Past/ }).click();
  const amounts = page.locator('.nx-bookings-amount');
  await expect(amounts).toHaveText([/\$20\.70.*Receipt total/, /\$36\.00.*Estimate/]);
  await expect(page.locator('.nx-bookings-preview-amount')).toHaveText('$20.70');
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator('.nx-bookings-preview')).toBeHidden();
  await expect(amounts.first()).toBeInViewport();
  await expect(amounts.first()).toHaveText(/\$20\.70.*Receipt total/);
});

test('a slow history switch hides old actions and the visit returns to the same filtered page', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/bookings?*', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('group') !== 'past') return route.continue();
    await ready;
    // A clean test database has a live fixture, but may have no history yet.
    const second = url.searchParams.get('page') === '2';
    const visit = {
      id: second ? process.env.E2E_FIXTURE_BOOKING_ID : 'history-first',
      status: 'completed', scheduledDate: '2026-12-01', scheduledStartTime: '10:00',
      scheduledEndTime: '12:00', durationMinutes: 120, totalPrice: 36,
      offeringLabel: 'Pet Care · Dog Walks', welperDisplayName: 'Jane D.',
    };
    await route.fulfill({ json: { data: [visit], page: second ? 2 : 1, total: 11, totalPages: 2 } });
  });
  await page.goto('/dashboard/bookings');
  const rows = page.locator('.nx-bookings-row');
  await expect(rows.first()).toBeVisible();
  try {
    await page.getByRole('button', { name: /^Past/ }).click();
    await expect(page).toHaveURL(/group=past/);
    await expect(rows).toHaveCount(0);
  } finally {
    release();
  }
  await expect(rows.first()).toBeVisible();
  await page.getByRole('button', { name: /^Next/ }).click();
  await expect(page).toHaveURL(/group=past&page=2/);
  await expect(page.locator('.nx-bookings-actions a[href*="/bookings/"]').first()).toHaveAttribute('href', /group=past&page=2/);
  await page.locator('.nx-bookings-actions a[href*="/bookings/"]').first().click();
  await page.getByRole('link', { name: 'Back to bookings' }).click();
  await expect(page).toHaveURL(/bookings\?group=past&page=2$/);
  await expect(page.getByRole('button', { name: /^Past/, pressed: true })).toBeVisible();
});

test('refresh keeps the current account and profile tabs', async ({ page }) => {
  await loginCustomerNextUi(page);
  for (const [path, label] of [['settings?tab=payment', 'Notifications'], ['profile', 'Favorites']]) {
    await page.goto('/dashboard/' + path);
    await page.getByRole('tab', { name: label }).click();
    await expect(page.getByRole('tab', { selected: true })).toHaveText(label);
    await page.reload();
    await expect(page.getByRole('tab', { selected: true })).toHaveText(label);
  }
});

test('profile photo editor returns keyboard focus without changing the picture', async ({ page }) => {
  await loginCustomerNextUi(page);
  await page.goto('/dashboard/profile');
  const trigger = page.locator('.nx-photo-trigger');
  await expect(trigger).toHaveAccessibleName(/photo/i);
  await trigger.press('Enter');
  const editor = page.getByRole('dialog');
  await expect(editor).toBeVisible();
  await expect(editor.locator('input[type=file]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(trigger).toBeFocused();
});
