import { expect, test, type Page } from '@playwright/test';
import { signUp } from './helpers';

async function addEnvelope(page: Page, category: string, period: string, limit: string): Promise<void> {
  await page.selectOption('#input-category', category);
  await page.selectOption('#input-period', period);
  await page.fill('#input-limit', limit);
  await page.click('#btn-add-budget');
  await expect(envelope(page, category)).toHaveCount(1);
}

const envelope = (page: Page, category: string) => page.locator('#budget-body tr').filter({ hasText: category });

test.describe('budgets', () => {
  test('a weekly envelope counts this week, a monthly one the whole month', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2031-06-25T12:00:00')); // a Wednesday
    await signUp(page);
    for (const [category, amount, date] of [
      ['Food', '100', '2031-06-04'], ['Food', '20', '2031-06-24'],
      ['Transport', '100', '2031-06-04'], ['Transport', '20', '2031-06-24'],
    ]) {
      await page.fill('#input-desc', `${category} ${date}`);
      await page.fill('#input-amount', amount);
      await page.selectOption('#input-type', 'expense');
      await page.fill('#input-category', category);
      await page.fill('#input-date', date);
      await page.click('#btn-add');
      await expect(page.locator('#transaction-body')).toContainText(`${category} ${date}`);
    }

    await page.goto('/budget.html');
    await addEnvelope(page, 'Food', 'weekly', '50');
    await addEnvelope(page, 'Transport', 'monthly', '200');
    await expect(envelope(page, 'Food').locator('.col-spent')).toHaveText('$20.00');
    await expect(envelope(page, 'Transport').locator('.col-spent')).toHaveText('$120.00');
  });

  test('budgets on a shared browser stay with the person who made them', async ({ page }) => {
    const email = await signUp(page);
    await page.goto('/budget.html');
    await addEnvelope(page, 'Food', 'monthly', '300');

    await page.click('#btn-logout');
    await signUp(page);
    await page.goto('/budget.html');
    await expect(page.locator('#envelope-count')).toHaveText('0 envelopes');

    await page.click('#btn-logout');
    await page.goto('/login.html');
    await page.fill('#input-email', email);
    await page.fill('#input-password', 'e2e-password-123');
    await page.click('#btn-login');
    await expect(page).toHaveURL(/index\.html$/);
    await page.goto('/budget.html');
    await expect(envelope(page, 'Food')).toHaveCount(1);
  });

  test('budgets saved before they were kept per account are not lost to the first login', async ({ page }) => {
    await signUp(page);
    await page.evaluate(() => localStorage.setItem('ec_budgets', JSON.stringify([
      { id: 'old', category: 'Health', limit: 80, period: 'monthly', createdAt: '2026-08-01T00:00:00.000Z' },
    ])));
    await page.goto('/budget.html');
    await page.getByRole('button', { name: 'Delete Health envelope' }).click();
    await page.reload();
    await expect(page.locator('#envelope-count')).toHaveText('0 envelopes');

    await page.click('#btn-logout');
    await signUp(page);
    await page.goto('/budget.html');
    await expect(envelope(page, 'Health')).toHaveCount(1);
  });

  test('a budget added in one tab shows up in another', async ({ page, context }) => {
    await signUp(page);
    await page.goto('/budget.html');
    const other = await context.newPage();
    await other.goto('/budget.html');
    await addEnvelope(page, 'Food', 'monthly', '300');
    await expect(envelope(other, 'Food')).toHaveCount(1);
  });
});
