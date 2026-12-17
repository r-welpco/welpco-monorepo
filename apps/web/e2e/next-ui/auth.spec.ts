import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { generateTestEmail, generateTestPassword, waitForFormReady } from '../helpers/test-helpers';

/**
 * Redesigned sign-in area. It follows the same per-browser switch as the
 * dashboard, read before sign-in, so the cookie is set up front here.
 */
async function turnOnNextUi(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([
    { name: 'welpco_ui', value: 'next', url: baseURL ?? 'http://localhost:8081' },
  ]);
}

// Navigation can keep the previous page mounted but hidden.
const authFrame = (page: Page) =>
  page.locator('.nx-auth[data-ui="next"]').filter({ visible: true }).first();

test.describe('Next UI sign-in area', () => {
  test('sign in, sign up and forgot password use the redesigned frame', async ({
    page,
    context,
    baseURL,
  }) => {
    await turnOnNextUi(context, baseURL);

    await page.goto('/login');
    await expect(authFrame(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();

    await page.goto('/register');
    await expect(authFrame(page)).toBeVisible();
    await expect(page.locator('.nx-auth-tip').filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByLabel('How Welpco works').filter({ visible: true }).first(),
    ).toBeVisible();

    await page.goto('/forgot-password');
    await expect(authFrame(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: /forgot your password/i })).toBeVisible();
  });

  test('the classic choice keeps the classic sign-in and registration pages', async ({ page, context, baseURL }) => {
    // Local releases may default to next, while CI defaults to opt-in.
    await context.addCookies([
      { name: 'welpco_ui', value: 'classic', url: baseURL ?? 'http://localhost:8081' },
    ]);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await expect(page.locator('[data-ui="next"]')).toHaveCount(0);

    await page.goto('/register');
    await expect(page.getByLabel('How Welpco works').first()).toBeAttached();
    await expect(page.locator('.nx-auth-tip')).toHaveCount(0);
  });

  test('a welper can sign up in the redesigned flow', async ({ page, context, baseURL }) => {
    await turnOnNextUi(context, baseURL);
    const email = generateTestEmail('welper-next');
    const password = generateTestPassword();

    await page.goto('/register');
    await waitForFormReady(page);
    await page.getByLabel(/email/i).first().fill(email);
    await page.getByLabel(/password/i, { exact: false }).first().fill(password);
    await page.getByRole('button', { name: /^continue$/i }).click();

    await page.getByRole('radio', { name: /become a welper/i }).click();
    await page.getByRole('button', { name: /^continue$/i }).click();

    await page.getByLabel(/first name/i).fill('Sage');
    await page.getByLabel(/last name/i).fill('Welper');
    await page.getByPlaceholder('416 555 1234').fill('4165551234');
    await page.getByLabel(/date of birth|birthday/i).fill('1995-01-01');
    await page.getByLabel(/terms/i).check();
    await page.getByLabel(/privacy/i).check();
    await page.getByRole('button', { name: /^continue$/i }).click();

    await page
      .getByRole('textbox', { name: /bio/i })
      .fill(
        'I am a thoughtful, reliable caregiver with five years of professional experience supporting families in busy households across the Toronto area.',
      );
    await expect(page.locator('.nx-auth-tip')).toBeVisible();
    await page.getByRole('button', { name: /^continue$/i }).click();

    await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
    await expect(page.locator('[data-ui="next"]').filter({ visible: true }).first()).toBeVisible();
  });
});
