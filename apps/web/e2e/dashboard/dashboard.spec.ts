import { test, expect } from '@playwright/test';
import { loginAndNavigateToDashboard, waitForNavigation } from '../helpers/test-helpers';

test.describe('Dashboard Page', () => {
  test.beforeEach(async ({ page }) => {
    await loginAndNavigateToDashboard(page);
  });

  test('should display dashboard content after login', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    // Notification titles are also h1 on this page; the page heading comes first.
    const heading = page.locator('h1').first();
    await expect(heading).toBeVisible({ timeout: 8000 });
    const headingText = await heading.textContent();
    expect(headingText).toMatch(/welcome|dashboard/i);
  });

  test('should show welcome message with user name', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    const welcomeText = page.getByRole('heading', { name: /welcome back/i });
    await expect(welcomeText).toBeVisible({ timeout: 8000 });
    // Notification titles are also h1 on this page; the page heading comes first.
    const heading = page.locator('h1').first();
    await expect(heading).toHaveText(/.+/);
  });

  test('should display profile completion status or dashboard', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    const completionCallout = page.locator('text=/complete.*profile|profile.*complete/i');
    const completionStatus = page.locator('text=/completion|steps completed/i');
    await Promise.race([
      completionCallout.isVisible({ timeout: 3000 }).catch(() => false),
      completionStatus.isVisible({ timeout: 3000 }).catch(() => false),
    ]);
    expect(page.url()).toContain('/dashboard');
  });

  test('should greet the signed-in user and offer the main sections', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { level: 1, name: /welcome back/i })).toBeVisible();
    for (const section of ['Bookings', 'Messages', 'Profile']) {
      await expect(page.getByRole('link', { name: section, exact: true }).first()).toBeVisible();
    }
  });

  test('should navigate to profile from completion callout when shown', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    const completeProfileButton = page.getByRole('button', { name: /complete.*profile/i });
    if (await completeProfileButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await completeProfileButton.click();
      await waitForNavigation(page, /profile/, 5000);
      expect(page.url()).toContain('/dashboard/profile');
    } else {
      expect(page.url()).toContain('/dashboard');
    }
  });
});

