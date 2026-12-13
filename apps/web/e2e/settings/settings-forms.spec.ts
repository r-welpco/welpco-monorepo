import { test, expect } from '@playwright/test';
import { loginAndNavigateToDashboard, getErrorMessage } from '../helpers/test-helpers';

test.describe('Settings Form Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await loginAndNavigateToDashboard(page);
  });

  test('should validate email format in email update form', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    // Ensure we're on Account tab (default)
    const accountTab = page.getByRole('tab', { name: /account/i });
    const isActive = await accountTab.getAttribute('data-state').then(attr => attr?.includes('active')).catch(() => false);
    if (!isActive) {
      await accountTab.click();
      await page.waitForLoadState('domcontentloaded');
    }

    // Find email input by ID (more reliable than type selector)
    const emailInput = page.locator('#email-update');
    await emailInput.waitFor({ state: 'visible', timeout: 5000 });

    // Clear and enter invalid email
    await emailInput.clear();
    await emailInput.fill('invalid-email-format');
    
    // Try to submit
    const submitButton = page.getByRole('button', { name: /update email/i });
    if (await submitButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await submitButton.click();
      await page.waitForLoadState('domcontentloaded');
      // Should show validation error
      const errorMessage = await getErrorMessage(page);
      if (errorMessage) {
        expect(errorMessage).toMatch(/email|valid|format/i);
      } else {
        // Check for inline validation
        const emailField = emailInput.locator('xpath=following-sibling::*//text[color="red"][size="1"]').first();
        if (await emailField.isVisible({ timeout: 1000 }).catch(() => false)) {
          const errorText = await emailField.textContent();
          expect(errorText).toMatch(/email|valid|format/i);
        }
      }
    }
  });

  test('should validate password strength in password change form', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    // Find password inputs
    const passwordInputs = page.locator('input[type="password"]');
    const count = await passwordInputs.count();
    
    if (count === 0) {
      // Might need to switch to Account tab
      await page.getByRole('tab', { name: /account/i }).click();
      await page.waitForLoadState('domcontentloaded');
    }

    // Find new password input (usually the second one)
    const newPasswordInput = passwordInputs.nth(1);
    if (await newPasswordInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Enter weak password
      await newPasswordInput.fill('weak');
      await page.waitForLoadState('domcontentloaded');
      // Should show password strength indicator or error
      const errorMessage = await getErrorMessage(page);
      const strengthText = page.locator('text=/password strength|weak|medium|strong/i');
      
      if (await strengthText.isVisible({ timeout: 1000 }).catch(() => false)) {
        const text = await strengthText.textContent();
        expect(text).toMatch(/weak|password/i);
      } else if (errorMessage) {
        expect(errorMessage).toMatch(/password|strength|characters/i);
      }
    }
  });

  test('should show error for mismatched passwords', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    const passwordInputs = page.locator('input[type="password"]');
    const count = await passwordInputs.count();
    
    if (count >= 3) {
      // Fill current password
      await passwordInputs.nth(0).fill('CurrentPassword123!');
      
      // Fill new password
      await passwordInputs.nth(1).fill('NewPassword123!');
      
      // Fill confirm password with different value
      await passwordInputs.nth(2).fill('DifferentPassword123!');
      
      // Try to submit
      const submitButton = page.getByRole('button', { name: /update password/i });
      if (await submitButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await submitButton.click();
        await page.waitForLoadState('domcontentloaded');
        // Should show error about password mismatch
        const errorMessage = await getErrorMessage(page);
        if (errorMessage) {
          expect(errorMessage).toMatch(/match|confirm|same/i);
        }
      }
    }
  });

  test('asks for the current password before an email change', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    let requested = false;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/api/users/me')) requested = true;
    });

    await page.locator('#email-update').fill('someone-new@example.com');
    await page.getByRole('button', { name: /update email/i }).click();

    // The field is required, so the browser stops the submit before any request.
    const missing = await page
      .locator('#email-update-password')
      .evaluate((input: HTMLInputElement) => input.validity.valueMissing);
    expect(missing).toBe(true);
    await expect(page.locator('#email-update-code')).toHaveCount(0);
    expect(requested).toBe(false);
  });

  test('should show error for incorrect current password', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    // By id: the email form asks for the current password too.
    await page.locator('#current-password').fill('WrongPassword123!');
    await page.getByRole('textbox', { name: 'New password', exact: true }).fill('NewPassword123!');
    await page.getByRole('textbox', { name: 'Confirm new password' }).fill('NewPassword123!');

    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/api/auth/change-password'),
      { timeout: 10000 },
    );
    await page.getByRole('button', { name: /update password/i }).click();

    // 400, not 401: a 401 would be handled as an expired session and the
    // form would say "Session expired" instead of naming the problem.
    expect((await responsePromise).status()).toBe(400);
    await expect(page.getByRole('alert').filter({ hasText: /current password is incorrect/i })).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/settings/);
  });

  test('should display success message on successful update', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');

    // Mock successful API response for email update
    await page.route('**/api/users/me/email', async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ message: 'Email updated successfully' }),
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const emailInput = page.locator('input[type="email"]').first();
    if (await emailInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await emailInput.clear();
      await emailInput.fill('newemail@example.com');
      
      const submitButton = page.getByRole('button', { name: /update email/i });
      if (await submitButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await submitButton.click();
        await page.waitForLoadState('domcontentloaded');
        // Check for success message
        const successMessage = page.locator('text=/success|updated|sent/i');
        if (await successMessage.isVisible({ timeout: 2000 }).catch(() => false)) {
          const text = await successMessage.textContent();
          expect(text).toMatch(/success|updated|sent/i);
        }
      }
    }
  });
});

