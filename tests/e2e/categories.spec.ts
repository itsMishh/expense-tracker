import { expect, test, type Page } from '@playwright/test';
import { addTransaction, signUp } from './helpers';

const suggested = (page: Page, category: string) => page.locator(`datalist option[value="${category}"]`);

test('typed categories are suggested again, but only to the account that typed them', async ({ page }) => {
  await signUp(page);
  // Where categories were kept before there was a key per account.
  await page.evaluate(() => localStorage.setItem('ec_custom_categories', JSON.stringify(['Old hobby'])));
  await addTransaction(page, { description: 'Clay', amount: '30', type: 'expense', category: 'Pottery' });
  await page.reload();
  await expect(suggested(page, 'Pottery')).not.toHaveCount(0);
  await expect(suggested(page, 'Old hobby')).toHaveCount(0);

  await page.click('#btn-logout');
  await signUp(page);
  await expect(suggested(page, 'Food')).not.toHaveCount(0);
  await expect(suggested(page, 'Pottery')).toHaveCount(0);
  await expect(suggested(page, 'Old hobby')).toHaveCount(0);
});
