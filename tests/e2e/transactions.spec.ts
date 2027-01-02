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

  for (const path of ['index.html', 'expenses.html']) {
    test(`pressing Enter twice on ${path} adds the transaction once`, async ({ page }) => {
      await page.goto(`/${path}`);
      await page.fill('#input-desc', 'Coffee');
      await page.fill('#input-amount', '4.50');
      await page.fill('#input-date', today());

      // Both presses in one task, so the second always lands while the first is saving.
      await page.locator('#input-amount').evaluate((el) => {
        for (let i = 0; i < 2; i++) {
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }
      });

      const rows = page.locator('#transaction-body tr').filter({ hasText: 'Coffee' });
      await expect(rows).toHaveCount(1);
      await page.reload();
      await expect(rows).toHaveCount(1);

      // The button has to work again afterwards.
      await page.fill('#input-desc', 'Bagel');
      await page.fill('#input-amount', '3.00');
      await page.fill('#input-date', today());
      await page.click('#btn-add');
      await expect(page.locator('#transaction-body')).toContainText('Bagel');
    });
  }

  test('imported text amounts keep their value in either number style', async ({ page }) => {
    const amounts: [text: string, shown: string | null][] = [
      ['12,50', '12.50'],
      ['1,250', '1,250.00'],
      ['1,234.56', '1,234.56'],
      ['1.234,57', '1,234.57'],
      ['1 234,58 $', '1,234.58'],
      ['$99.95', '99.95'],
      ['12,34,5', null], // no sensible reading, so the row is skipped
    ];
    // goto waits for the page's script, which has to be listening before the file is picked.
    await page.goto('/index.html');
    // The page already has SheetJS loaded, so it can build the workbook too.
    const workbook = await page.evaluate(({ rows }) => {
      const { XLSX } = window as any;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
      return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string;
    }, {
      rows: [
        ['Description', 'Amount', 'Type', 'Category', 'Date'],
        ...amounts.map(([text], i) => [`Row ${i}`, text, 'Expense', 'Food', today()]),
      ],
    });
    await page.setInputFiles('#input-import', {
      name: 'amounts.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(workbook, 'base64'),
    });

    await expect(page.getByText('Imported 6, skipped 1 row(s)')).toBeVisible();
    for (const [i, [, shown]] of amounts.entries()) {
      const row = page.locator('#transaction-body tr').filter({ hasText: `Row ${i}` });
      if (shown === null) await expect(row).toHaveCount(0);
      else await expect(row.locator('.col-amount')).toHaveText(new RegExp(`(^|[^\\d,.])${shown.replace('.', '\\.')}$`));
    }
  });
});
