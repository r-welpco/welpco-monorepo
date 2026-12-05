import type { Page } from '@playwright/test';
import {
  loginAndNavigateToDashboard,
  loginAsWelperAndNavigateToDashboard,
} from '../helpers/test-helpers';

/** Turn the redesigned dashboard on for this browser (same cookie Settings writes). */
export async function enableNextUi(page: Page): Promise<void> {
  await page.context().addCookies([
    { name: 'welpco_ui', value: 'next', domain: 'localhost', path: '/' },
  ]);
}

// The shared login helpers clear cookies first, so the switch goes on afterwards.
export async function loginCustomerNextUi(page: Page): Promise<void> {
  await loginAndNavigateToDashboard(page);
  await enableNextUi(page);
}

export async function loginWelperNextUi(page: Page): Promise<void> {
  await loginAsWelperAndNavigateToDashboard(page);
  await enableNextUi(page);
}
