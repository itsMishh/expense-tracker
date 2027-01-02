import { expect, type Page } from '@playwright/test';

/**
 * The compose stack keeps its data in a named volume across runs, so every test
 * needs an account no previous run could have created.
 */
export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

export const PASSWORD = 'e2e-password-123';

/** Signs up through the real form and waits for the redirect to the dashboard. */
export async function signUp(page: Page, email = uniqueEmail()): Promise<string> {
  await page.goto('/signup.html');
  await page.fill('#input-email', email);
  await page.fill('#input-password', PASSWORD);
  await page.click('#btn-signup');
  await expect(page).toHaveURL(/index\.html$/);
  await page.waitForLoadState(); // the URL changes before the page's scripts have wired its buttons
  return email;
}

/** yyyy-mm-dd for today — the dashboard only shows the current month. */
export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export async function addTransaction(
  page: Page,
  tx: { description: string; amount: string; type: 'income' | 'expense'; category?: string; date?: string },
): Promise<void> {
  await page.fill('#input-desc', tx.description);
  await page.fill('#input-amount', tx.amount);
  await page.selectOption('#input-type', tx.type);
  if (tx.category) await page.fill('#input-category', tx.category);
  await page.fill('#input-date', tx.date ?? today());
  await page.click('#btn-add');
  await expect(page.locator('#transaction-body')).toContainText(tx.description);
}
