import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { generateTestEmail, generateTestPassword } from '../helpers/test-helpers';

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
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.locator('.nx-auth-tip')).toHaveCount(0);
    await expect(
      page.getByLabel('How Welpco works').filter({ visible: true }).first(),
    ).toBeVisible();

    await page.goto('/forgot-password');
    await expect(authFrame(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: /forgot your password/i })).toBeVisible();
  });

  test('keyboard users can recover a password and switch accounts on a narrow phone', async ({ page, context, baseURL }) => {
    await turnOnNextUi(context, baseURL);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/login');
    await page.locator('#login-email').press('Tab');
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toBeFocused();
    await page.keyboard.press('Enter');
    const send = page.getByRole('button', { name: 'Send reset link' });
    await expect(send).toBeVisible();
    expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto('/fr/register');
    await page.locator('#signup-password').fill('abc');
    await page.locator('#signup-password').press('Enter');
    await expect(page.locator('#signup-password-error')).toBeVisible();
    await expect(page.locator('#signup-password-strength')).toHaveCount(0);
    const submit = page.getByRole('button', { name: 'Continuer' });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await submit.press('Tab');
    await expect(page.getByRole('link', { name: 'Se connecter' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/fr\/login/);
  });

  test('changing language preserves booking and recovery links', async ({ page, context, baseURL }) => {
    await turnOnNextUi(context, baseURL);
    const target = '/dashboard/booking/new?welperId=test&offeringId=sample';
    await page.goto('/login?next=' + encodeURIComponent(target));
    await page.getByRole('button', { name: 'Français' }).click();
    await expect(page.getByRole('heading', { name: 'Bon retour' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('next')).toBe(target);
    await page.goto('/fr/reset-password?token=example');
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Reset password', exact: true })).toBeVisible();
    await expect(page.locator('#reset-password')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('token')).toBe('example');
  });

  test('customers return to their original destination after registration', async ({ page, context, baseURL }) => {
    await turnOnNextUi(context, baseURL);
    const target = '/dashboard/bookings?group=past';
    await page.goto('/login?next=' + encodeURIComponent(target));
    await page.getByRole('link', { name: 'Create an account' }).click();
    await page.locator('#signup-email').fill(generateTestEmail('return'));
    await page.locator('#signup-password').fill(generateTestPassword());
    const proceed = page.getByRole('button', { name: 'Continue', exact: true });
    await proceed.click();
    await expect(page.getByText('Step 1 of 2', { exact: true })).toBeVisible();
    await page.getByRole('radio', { name: /find help/i }).click();
    await proceed.click();
    await expect(page.getByText('Step 2 of 2', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText('Step 1 of 2', { exact: true })).toBeVisible();
    await proceed.click();
    await page.getByLabel(/first name/i).fill('Avery');
    await page.getByLabel(/last name/i).fill('Tester');
    await page.getByPlaceholder('416 555 1234').fill('4165551234');
    await page.getByLabel(/date of birth|birthday/i).fill('1995-01-01');
    await page.getByLabel(/terms/i).check();
    await page.getByLabel(/privacy/i).check();
    await proceed.click();
    await expect(page).toHaveURL(target, { timeout: 30000 });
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
    await expect(authFrame(page)).toBeVisible();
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
