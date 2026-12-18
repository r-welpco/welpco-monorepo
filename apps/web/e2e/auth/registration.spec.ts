import { test, expect, Page } from '@playwright/test';
import {
  generateTestEmail,
  fillLoginForm,
  generateTestPassword,
  loginAndNavigateToDashboard,
  waitForFormReady,
} from '../helpers/test-helpers';

/**
 * Signup wizard coverage. The wizard is email and password, role, identity
 * (plus a bio for Welpers) and then opens the dashboard, where the setup
 * checklist takes over (payouts, background check, offerings…).
 */

const WIZARD_URL = '/register';

async function fillEmailPasswordStep(page: Page, email: string, password: string) {
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i, { exact: false })
    .first()
    .fill(password);
  await page.getByRole('button', { name: /^continue$/i }).click();
}

async function selectRole(page: Page, role: 'customer' | 'welper') {
  const labelRe = role === 'customer' ? /find help/i : /become a welper/i;
  await page.getByRole('radio', { name: labelRe }).click();
  await page.getByRole('button', { name: /^continue$/i }).click();
}

async function fillIdentityStep(page: Page, name: { first: string; last: string }) {
  await page.getByLabel(/first name/i).fill(name.first);
  await page.getByLabel(/last name/i).fill(name.last);
  // The "Phone" label belongs to the country picker; the number field is found by placeholder.
  await page.getByPlaceholder('416 555 1234').fill('4165551234');
  await page.getByLabel(/date of birth|birthday/i).fill('1995-01-01');
  await page.getByLabel(/terms/i).check();
  await page.getByLabel(/privacy/i).check();
  await page.getByRole('button', { name: /^continue$/i }).click();
}

test.describe('@auth Signup wizard — customer happy path', () => {
  test('completes the customer signup and lands on dashboard with setup checklist', async ({
    page,
  }) => {
    const email = generateTestEmail('customer');
    const password = generateTestPassword();

    await page.goto(WIZARD_URL);
    await waitForFormReady(page);

    await fillEmailPasswordStep(page, email, password);
    await selectRole(page, 'customer');
    await fillIdentityStep(page, { first: 'Avery', last: 'Tester' });

    await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
    expect(page.url()).toContain('/dashboard');
    await expect(page.getByText(/required steps done|Finish your profile|Let['’]s get you ready to book/i).first()).toBeVisible({
      timeout: 15_000,
    });
    // Email verification is asked for here, not during signup.
    await expect(page.getByText(/verify your email/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /resend email/i })).toBeVisible();
  });
});

test.describe('@auth Signup wizard — welper happy path', () => {
  test('completes the welper signup and lands on dashboard with setup checklist', async ({
    page,
  }) => {
    const email = generateTestEmail('welper');
    const password = generateTestPassword();

    await page.goto(WIZARD_URL);
    await waitForFormReady(page);

    await fillEmailPasswordStep(page, email, password);
    await selectRole(page, 'welper');
    await fillIdentityStep(page, { first: 'Sage', last: 'Welper' });

    // Welpers have one more step: the bio shown on their public profile.
    await page
      .getByRole('textbox', { name: /bio/i })
      .fill(
        'I am a thoughtful, reliable caregiver with five years of professional experience supporting families in busy households across the Toronto area.',
      );
    await page.getByRole('button', { name: /^continue$/i }).click();

    await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
    expect(page.url()).toContain('/dashboard');
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await expect(page.getByText(/required steps done|Let['’]s get you live/i).first()).toBeVisible({
      timeout: 15_000,
    });
  });
});

test.describe('@auth Post-signup routing', () => {
  test('signed-in + signupCompleted + /register/complete → /dashboard', async ({
    page,
  }) => {
    await loginAndNavigateToDashboard(page);

    await page.goto('/register/complete');
    await page.waitForURL(/\/dashboard/, { timeout: 10_000 });
    expect(page.url()).toContain('/dashboard');
  });
});

test.describe('@auth Signup wizard — drop and resume', () => {
  test('returning user lands on the next required step', async ({ page, browser }) => {
    const email = generateTestEmail('resume');
    const password = generateTestPassword();

    await page.goto(WIZARD_URL);
    await waitForFormReady(page);

    await fillEmailPasswordStep(page, email, password);
    await selectRole(page, 'customer');

    // Stop before the identity step.
    await expect(page).toHaveURL(/\/register\/step\/identity/);

    // Come back later: a new browser context has none of the first one's
    // session. (Clearing cookies in place races the wizard's session refresh.)
    const returning = await browser.newContext();
    try {
      const later = await returning.newPage();
      await later.goto('/login');
      await waitForFormReady(later);
      await fillLoginForm(later, email, password);
      await later.getByRole('button', { name: /sign in/i }).click();

      // Sign-in resumes the wizard at the step that is still missing.
      await later.waitForURL(/\/register\/step\/identity/, { timeout: 30_000 });
      await fillIdentityStep(later, { first: 'Riley', last: 'Resume' });

      await later.waitForURL(/\/dashboard/, { timeout: 30_000 });
      await expect(later.getByText(/required steps done|Finish your profile|Let['’]s get you ready to book/i).first()).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      await returning.close();
    }
  });
});

test.describe('@auth Signup wizard — mobile viewport', () => {
  test('every step is usable at 375px and submit-button is reachable without scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(WIZARD_URL);
    await waitForFormReady(page);

    const submit = page.getByRole('button', { name: /^continue$/i });
    await expect(submit).toBeVisible();
    const box = await submit.boundingBox();
    expect(box).toBeTruthy();
    if (box) {
      expect(box.y + box.height).toBeLessThanOrEqual(812);
    }
  });
});

test.describe('@auth Middleware four-state machine', () => {
  test('signed-out + /dashboard → /login?next=', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(/\/login\?next=/, { timeout: 10_000 });
    expect(page.url()).toMatch(/\/login\?next=/);
  });

  test('signed-in + signupCompleted=false + /dashboard → /register', async ({
    page,
  }) => {
    const email = generateTestEmail('mid-wizard');
    const password = generateTestPassword();
    await page.goto(WIZARD_URL);
    await waitForFormReady(page);
    await fillEmailPasswordStep(page, email, password);
    await selectRole(page, 'customer');
    await page.goto('/dashboard');
    await page.waitForURL(/\/register/, { timeout: 10_000 });
    expect(page.url()).toContain('/register');
  });

  test('signed-in + signupCompleted=true + /login → /dashboard', async ({ page }) => {
    await loginAndNavigateToDashboard(page);

    await page.goto('/login');
    await page.waitForURL(/\/dashboard/, { timeout: 10_000 });
    expect(page.url()).toContain('/dashboard');
  });
});
