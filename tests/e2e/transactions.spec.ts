import { expect, test } from '@playwright/test';
import { addTransaction, signUp, today } from './helpers';

test.describe('transactions', () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
  });

  test('an added transaction appears in the table and survives a reload', async ({ page }) => {
    await addTransaction(page, { description: 'Weekly groceries', amount: '82.40', type: 'expense', category: 'Food' });

    const row = page.locator('#transaction-body tr').filter({ hasText: 'Weekly groceries' });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('82.40');
    await expect(row).toContainText('Food');

    // The reload is the assertion that matters: it proves the row came back from the
    // backend rather than only ever existing in this page's DOM.
    await page.reload();
    await expect(page.locator('#transaction-body tr').filter({ hasText: 'Weekly groceries' })).toHaveCount(1);
  });

  test('the overview cards reflect income and expenses', async ({ page }) => {
    await addTransaction(page, { description: 'Paycheque', amount: '2000.00', type: 'income', category: 'Salary' });
    await addTransaction(page, { description: 'Rent', amount: '1200.00', type: 'expense', category: 'Housing' });

    await expect(page.locator('#overview-income')).toContainText('2,000.00');
    await expect(page.locator('#overview-expenses')).toContainText('1,200.00');
    await expect(page.locator('#overview-balance')).toContainText('800.00');
    await expect(page.locator('#transaction-count')).toHaveText('2 this month');
  });

  test('the empty state shows for a brand new account', async ({ page }) => {
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#transaction-count')).toHaveText('0 this month');
  });

  test('an invalid entry is rejected in the browser without being saved', async ({ page }) => {
    await page.fill('#input-desc', 'Missing the amount');
    await page.fill('#input-date', new Date().toISOString().slice(0, 10));
    await page.click('#btn-add');

    await expect(page.locator('#entry-error-msg')).toBeVisible();
    await expect(page.locator('#transaction-body')).not.toContainText('Missing the amount');
  });

  for (const path of ['/index.html', '/expenses.html']) {
    test(`pressing Enter twice adds one transaction on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.fill('#input-desc', 'Coffee');
      await page.fill('#input-amount', '4.50');
      await page.locator('#input-amount').press('Enter');
      await page.locator('#input-amount').press('Enter');

      await expect(page.locator('#transaction-body tr')).toHaveCount(1);
      await page.reload();
      await expect(page.locator('#transaction-body tr')).toHaveCount(1);
    });
  }

  test('a spreadsheet amount with a decimal comma keeps its value', async ({ page }) => {
    const amounts = ['12,50', '1.234,50', '1,234.50', '1,234', '$7.25', '1,234,50'];
    const file = await page.evaluate(({ amounts, date }) => {
      const { XLSX } = window as any;
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(amounts.map(a => (
        { Description: `Row ${a}`, Amount: a, Type: 'Expense', Category: 'Food', Date: date }))), 'Sheet1');
      return XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string;
    }, { amounts, date: today() });
    await page.setInputFiles('#input-import', {
      name: 'amounts.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(file, 'base64'),
    });

    await expect(page.locator('.app-toast')).toContainText('Imported 5, skipped 1');
    const saved = await page.locator('#transaction-body tr').evaluateAll(rows => rows.map(r =>
      `${r.querySelector('.col-desc')!.textContent} = ${r.querySelector('.col-amount')!.textContent}`));
    expect(saved.sort()).toEqual([
      'Row $7.25 = $7.25',
      'Row 1,234 = $1,234.00',
      'Row 1,234.50 = $1,234.50',
      'Row 1.234,50 = $1,234.50',
      'Row 12,50 = $12.50',
    ]);
  });

  test('a deleted transaction can be restored with undo', async ({ page }) => {
    await addTransaction(page, { description: 'Mistaken entry', amount: '10.00', type: 'expense' });

    const row = page.locator('#transaction-body tr').filter({ hasText: 'Mistaken entry' });
    await row.getByRole('button', { name: /delete/i }).click();
    await expect(page.locator('#transaction-body')).not.toContainText('Mistaken entry');

    await page.getByRole('button', { name: /undo/i }).click();
    await expect(page.locator('#transaction-body')).toContainText('Mistaken entry');

    // Undo re-creates the row through the API, so it has to still be there after a reload.
    await page.reload();
    await expect(page.locator('#transaction-body')).toContainText('Mistaken entry');
  });

  test('one account never sees another account\'s transactions', async ({ page }) => {
    await addTransaction(page, { description: 'Private purchase', amount: '55.00', type: 'expense' });

    // Same browser, brand new account: the dashboard must come back empty. This is the
    // browser-level counterpart to TransactionApiTest's tenant isolation checks.
    await page.click('#btn-logout');
    await signUp(page);

    await expect(page.locator('#transaction-body')).not.toContainText('Private purchase');
    await expect(page.locator('#transaction-count')).toHaveText('0 this month');
  });
});
