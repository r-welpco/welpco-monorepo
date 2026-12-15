import { test, expect } from '@playwright/test';
import { loginCustomerNextUi } from './helpers';

/**
 * The built app sends a Content-Security-Policy without 'unsafe-eval'.
 * A script the policy blocks shows up as a browser console error.
 */
test('main pages run without Content-Security-Policy violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Content Security Policy')) {
      violations.push(message.text());
    }
  });

  await page.goto('/');
  await expect(page.locator('h1').first()).toBeVisible();

  await loginCustomerNextUi(page);
  for (const path of ['/dashboard', '/dashboard/booking/new?welperId=bb27a694-b493-4fc1-a651-4f21f1521b7a']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }

  expect(violations).toEqual([]);
});
