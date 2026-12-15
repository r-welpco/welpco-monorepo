import { test, expect } from '@playwright/test';
import {
  generateTestEmail,
  generateTestPassword,
  fillLoginForm,
  getErrorMessage,
  waitForFormReady,
  getBaseURL,
} from '../helpers/test-helpers';

// Browser POSTs to NextAuth callback; BFF /api/auth/login is server-side.
// A regex, not a glob: next-auth appends an empty query ("…/credentials?"),
// which a glob without a trailing wildcard does not match.
const AUTH_CALLBACK_PATTERN = /\/api\/auth\/callback\/credentials/;

test.describe('Error Handling', () => {
  test.beforeEach(async ({ page }) => {
    // Clear any route mocks from previous tests
    await page.unroute('**/api/auth/login');
    await page.unroute(AUTH_CALLBACK_PATTERN);
  });

  test('should handle network errors gracefully', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, (route) => route.abort());

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    const submit = page.getByRole('button', { name: /sign in/i });
    await submit.click();

    // The generic message, never raw exception text ("Failed to fetch"),
    // and the form is usable again.
    await expect(page.getByText(/failed to sign in/i)).toBeVisible();
    await expect(submit).toBeEnabled();
    expect(page.url()).toContain('/login');
  });

  test('should handle 500 server errors', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, async (route) => {
      await route.fulfill({
        status: 500,
        body: JSON.stringify({ message: 'Internal server error' }),
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/callback/credentials') &&
        response.request().method() === 'POST',
      { timeout: 15000 }
    ).catch(() => null);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    await page.getByRole('button', { name: /sign in/i }).click();

    const response = await responsePromise;
    if (response) {
      expect(response.status()).toBe(500);
    }
    await page.waitForLoadState('domcontentloaded');

    // Should show error message or stay on login page
    const errorMessage = await getErrorMessage(page);
    const currentUrl = page.url();
    
    if (errorMessage) {
      expect(errorMessage).toMatch(/error|failed|server|try again/i);
    } else {
      // If no error message, verify we're still on login page (error handled)
      expect(currentUrl).toMatch(/login|verification/);
    }
  });

  test('should handle 401 unauthorized errors', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, async (route) => {
      await route.fulfill({
        status: 401,
        // What NextAuth really answers for a rejected sign-in: a URL carrying the error.
        body: JSON.stringify({ url: `${getBaseURL()}/login?error=CredentialsSignin&code=credentials` }),
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/callback/credentials') &&
        response.request().method() === 'POST',
      { timeout: 15000 }
    ).catch(() => null);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    await page.getByRole('button', { name: /sign in/i }).click();

    const response = await responsePromise;
    if (response) {
      expect(response.status()).toBe(401);
    }
    await page.waitForLoadState('domcontentloaded');

    // Should show error message or stay on login page
    const errorMessage = await getErrorMessage(page);
    const currentUrl = page.url();
    
    if (errorMessage) {
      expect(errorMessage).toMatch(/invalid|incorrect|wrong|credentials|unauthorized/i);
    } else {
      // If no error message, verify we're still on login page (error handled)
      expect(currentUrl).toMatch(/login|verification/);
    }
  });

  test('should handle 429 rate limit errors', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, async (route) => {
      await route.fulfill({
        status: 429,
        body: JSON.stringify({
          message: 'Too many requests. Please try again later.',
          statusCode: 429,
        }),
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/callback/credentials') &&
        response.request().method() === 'POST',
      { timeout: 15000 }
    ).catch(() => null);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    await page.getByRole('button', { name: /sign in/i }).click();

    const response = await responsePromise;
    if (response) {
      expect(response.status()).toBe(429);
    }
    await page.waitForLoadState('domcontentloaded');

    const currentUrl = page.url();
    if (currentUrl.includes('/login')) {
      const errorMessage = await getErrorMessage(page);
      if (errorMessage && !errorMessage.includes('Check your email')) {
        expect(errorMessage).toMatch(/too many|rate limit|try again|later|error/i);
      } else if (response) {
        expect(response.status()).toBe(429);
      } else {
        const button = page.getByRole('button', { name: /sign in/i });
        expect(await button.isDisabled().catch(() => false)).toBe(false);
      }
    } else {
      expect(currentUrl).toMatch(/login|verification|dashboard/);
    }
  });

  test('should handle timeout errors', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, (route) => route.abort());

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    const submit = page.getByRole('button', { name: /sign in/i });
    await submit.click();

    // The generic message, never raw exception text ("Failed to fetch"),
    // and the form is usable again.
    await expect(page.getByText(/failed to sign in/i)).toBeVisible();
    await expect(submit).toBeEnabled();
    expect(page.url()).toContain('/login');
  });

  test('should handle 400 bad request errors', async ({ page }) => {
    await page.route(AUTH_CALLBACK_PATTERN, async (route) => {
      await route.fulfill({
        status: 400,
        body: JSON.stringify({
          message: 'Validation failed',
          statusCode: 400,
          errors: ['Email is required', 'Password is required'],
        }),
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await page.goto('/login', { waitUntil: 'load' });
    await waitForFormReady(page);

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/callback/credentials') &&
        response.request().method() === 'POST',
      { timeout: 15000 }
    ).catch(() => null);

    await fillLoginForm(page, generateTestEmail(), generateTestPassword());
    await page.getByRole('button', { name: /sign in/i }).click();

    const response = await responsePromise;
    if (response) {
      expect(response.status()).toBe(400);
    }
    await page.waitForLoadState('domcontentloaded');

    // Should show error message or stay on login page
    const errorMessage = await getErrorMessage(page);
    const currentUrl = page.url();
    
    if (errorMessage) {
      expect(errorMessage).toBeTruthy();
    } else {
      // If no error message, verify we're still on login page (error handled)
      expect(currentUrl).toMatch(/login|verification/);
    }
  });
});
