import { test, expect } from '@playwright/test';
import { loginCustomerNextUi } from './helpers';

const WELPER_ID = 'bb27a694-b493-4fc1-a651-4f21f1521b7a';

/** The Repeat choice on the booking form. Nothing is submitted. */
test.describe('Next UI recurring booking', () => {
  test('the booking form offers a weekly repeat with an end', async ({ page }) => {
    test.setTimeout(120_000);
    await loginCustomerNextUi(page);
    await page.goto(`/dashboard/booking/new?welperId=${WELPER_ID}`, { waitUntil: 'domcontentloaded' });

    const repeat = page.getByRole('group', { name: 'Repeat' });
    await expect(repeat).toBeVisible({ timeout: 60_000 });
    await expect(repeat.getByRole('button', { name: 'One time' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Ends' })).toHaveCount(0);

    await repeat.getByRole('button', { name: 'Every week' }).click();
    const ends = page.getByRole('group', { name: 'Ends' });
    await expect(ends.getByRole('button', { name: 'Until I stop it' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('You are charged after each visit, never for the series up front.')).toBeVisible();

    await ends.getByRole('button', { name: 'On a date' }).click();
    await expect(page.getByLabel('Last day for a visit')).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Pick the last day for a visit.' })).toBeVisible();

    await repeat.getByRole('button', { name: 'One time' }).click();
    await expect(page.getByRole('group', { name: 'Ends' })).toHaveCount(0);
  });
});
