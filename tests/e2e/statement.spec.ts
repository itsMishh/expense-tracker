import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { signUp } from './helpers';

/**
 * Statement import, driven with real PDFs: each fixture is laid out in HTML and printed by
 * Chromium, so the text positions the parser sees come from an actual PDF writer. No real
 * statement is committed; the layouts copy the general shapes banks use, with made-up data.
 */
async function pdf(page: Page, body: string): Promise<Buffer> {
  const printer = await page.context().newPage();
  await printer.setContent(`<style>
    body { font: 11px Arial; } td { padding: 2px 10px 2px 0; white-space: nowrap; }
    td.n { text-align: right; } table { border-collapse: collapse; }
  </style>${body}`);
  const file = await printer.pdf({ format: 'Letter' });
  await printer.close();
  return file;
}

/** Cells that look like amounts are right-aligned, as on a statement. */
function table(rows: string[][]): string {
  const cell = (c: string) => `<td${/^[-(]?\$?[-\d,]+\.\d\d/.test(c) ? ' class="n"' : ''}>${c}</td>`;
  return `<table>${rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</table>`;
}

async function upload(page: Page, buffer: Buffer, name = 'statement.pdf'): Promise<void> {
  await page.setInputFiles('#input-import', { name, mimeType: 'application/pdf', buffer });
}

const rowsIn = (page: Page) => page.locator('.statement__row');
const saved = (page: Page) => page.locator('#transaction-body tr');

/** What the review shows, one "date | description | category | amount | ticked" per row. */
async function review(page: Page): Promise<string[]> {
  await expect(page.locator('dialog.statement')).toBeVisible();
  return rowsIn(page).evaluateAll(trs => trs.map((tr) => {
    const [check, desc, cat] = Array.from(tr.querySelectorAll('input'));
    const date = tr.querySelector('.statement__date')!.textContent;
    const amount = tr.querySelector('.statement__amount')!.textContent;
    return [date, desc.value, cat.value, amount, check.checked ? 'on' : 'off'].join(' | ');
  }));
}

const JULY = `<p>Statement period: Jul 05, 2026 to Aug 04, 2026</p><p>Payment due date: Aug 25, 2026</p>
  ${table([['Previous balance', '$500.00'], ['Purchases', '$1,312.94'], ['Minimum payment', '$10.00']])}<h3>Transactions</h3>
  ${table([
    ['JUL 06', 'JUL 07', 'TIM HORTONS #1234 TORONTO ON', '$4.85'],
    ['JUL 09', 'JUL 10', 'LOBLAWS 1029 TORONTO ON', '$88.10'],
    ['JUL 15', 'JUL 15', 'PAYMENT - THANK YOU / PAIEMENT - MERCI', '-$500.00'],
    ['JUL 20', 'JUL 21', 'ACME WIDGETS 74529003200012345678901', '$1,219.99'],
    ['JUL 22', 'JUL 23', 'ACME WIDGETS REFUND', '-$20.00'],
  ])}`;

test.describe('statement import', () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
    await page.goto('/expenses.html');
  });

  test('reads a statement, lets it be checked, then saves it', async ({ page }) => {
    const apiCalls: string[] = [];
    page.on('request', r => { if (r.method() === 'POST') apiCalls.push(r.url()); });
    await upload(page, await pdf(page, JULY));

    expect(await review(page)).toEqual([
      'Jul 6, 2026 | TIM HORTONS #1234 TORONTO ON | Food | $4.85 | on',
      'Jul 9, 2026 | LOBLAWS 1029 TORONTO ON | Food | $88.10 | on',
      'Jul 15, 2026 | PAYMENT - THANK YOU / PAIEMENT - MERCI |  | -$500.00 | off',
      'Jul 20, 2026 | ACME WIDGETS | Other | $1,219.99 | on',
      'Jul 22, 2026 | ACME WIDGETS REFUND | Other | -$20.00 | off',
    ]);
    await expect(page.locator('.statement__head')).toContainText('the same as the total on your statement');
    await expect(rowsIn(page).nth(2)).toContainText('Card payment: not added');
    expect(apiCalls).toEqual([]); // nothing is sent until the person confirms

    await rowsIn(page).nth(3).locator('.statement__cat input').fill('Hobbies');
    await page.getByRole('button', { name: 'Add 3 transactions' }).click();

    await expect(saved(page)).toHaveCount(3);
    await page.reload();
    await page.click('#filter-all');
    await expect(saved(page)).toHaveCount(3);
    await expect(saved(page).filter({ hasText: 'ACME WIDGETS' })).toContainText('Hobbies');
    await expect(page.locator('#overview-total')).toHaveText('$1,312.94');
  });

  test('a second upload is recognised, and an import can be undone', async ({ page }) => {
    const file = await pdf(page, JULY);
    await upload(page, file);
    await rowsIn(page).nth(3).locator('.statement__cat input').fill('Hobbies');
    await page.getByRole('button', { name: 'Add 3 transactions' }).click();
    await expect(saved(page)).toHaveCount(3);

    await upload(page, file);
    const again = await review(page);
    expect(again.every(r => r.endsWith('off'))).toBe(true);
    expect(again[3]).toContain('| Hobbies |'); // remembered from the last time
    await expect(page.locator('.statement__tag', { hasText: 'Already added' })).toHaveCount(3);
    await expect(page.locator('.statement .btn--add')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.statement')).toHaveCount(0);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(saved(page)).toHaveCount(0);
  });

  test('works from the dashboard, where a ticked refund counts as income', async ({ page }) => {
    await page.goto('/index.html');
    await upload(page, await pdf(page, JULY));
    await rowsIn(page).nth(4).locator('input[type=checkbox]').check();
    await page.getByRole('button', { name: 'Add 4 transactions' }).click();

    await expect(saved(page)).toHaveCount(4);
    await expect(page.locator('#overview-income')).toContainText('20.00');
  });

  test('December purchases on a January statement get the earlier year', async ({ page }) => {
    await upload(page, await pdf(page, `<p>Closing date 01/08/26</p>${table([
      ['12/28', 'CORNER STORE', '12.00'], ['01/03', 'CORNER STORE', '8.50'],
    ])}`));
    const rows = await review(page);
    expect(rows[0]).toMatch(/^Dec 28, 2025 /);
    expect(rows[1]).toMatch(/^Jan 3, 2026 /);
  });

  test('a side panel and a foreign amount are not mistaken for the price', async ({ page }) => {
    await upload(page, await pdf(page, `<p>Statement date: August 4, 2026</p>${table([
      ['001', 'Jul. 6', 'Jul. 7', 'BOOK SHOP LONDON', '10.00', '18.73', '&nbsp;&nbsp;&nbsp;', 'Credit limit', '$5,000.00'],
      ['002', 'Jul. 8', 'Jul. 9', 'CORNER STORE', '', '5.25', '', 'Available credit', '$4,100.00'],
      ['003', 'Jul. 9', 'Jul. 9', 'SHOE STORE', '', '60.00 CR', '', '', ''],
      ['004', 'Jul. 12', 'Jul. 13', 'CORNER STORE', '', '7.75', '', '', ''],
    ])}`));
    expect(await review(page)).toEqual([
      'Jul 6, 2026 | BOOK SHOP LONDON | Other | $18.73 | on',
      'Jul 8, 2026 | CORNER STORE | Other | $5.25 | on',
      'Jul 9, 2026 | SHOE STORE | Other | -$60.00 | off',
      'Jul 12, 2026 | CORNER STORE | Other | $7.75 | on',
    ]);
  });

  test('dates written day first are worked out from the statement', async ({ page }) => {
    await upload(page, await pdf(page, `<p>Statement date 28/07/2026</p>${table([
      ['03/07/2026', 'CORNER STORE', '5.00'], ['19/07/2026', 'BOOK SHOP', '9.00'],
    ])}`));
    const rows = await review(page);
    expect(rows[0]).toMatch(/^Jul 3, 2026 /);
    expect(rows[1]).toMatch(/^Jul 19, 2026 /);
  });

  test('a French statement is read', async ({ page }) => {
    await upload(page, await pdf(page, `<p>Date du relevé : 4 août 2026</p><table>
      <tr><td>6 juil.</td><td>8 juil.</td><td>ÉPICERIE DU COIN</td><td class="n">1 234,56 $</td></tr>
      <tr><td>31 juil.</td><td>1 août</td><td>CAFÉ DU PARC</td><td class="n">4,50 $</td></tr></table>`));
    const rows = await review(page);
    expect(rows[0]).toMatch(/^Jul 6, 2026 \| ÉPICERIE DU COIN \| .* \| \$1,234\.56 /);
    expect(rows[1]).toMatch(/^Jul 31, 2026 \| CAFÉ DU PARC \| .* \| \$4\.50 /);
  });

  test('asks for the year when the statement never shows one', async ({ page }) => {
    await upload(page, await pdf(page, table([['Mar 3', 'CORNER STORE', '5.00']])));
    await page.locator('.app-modal__input').fill('2025');
    await page.getByRole('button', { name: 'OK' }).click();
    expect((await review(page))[0]).toMatch(/^Mar 3, 2025 /);
  });

  test('a dated line that cannot be read is shown, not dropped', async ({ page }) => {
    await upload(page, await pdf(page, `<p>Statement date: August 4, 2026</p>${table([
      ['JUL 06', 'JUL 07', 'CORNER STORE', '$5.00'], ['JUL 08', 'JUL 09', 'SMUDGED SHOP', '$??'],
    ])}`));
    expect(await review(page)).toHaveLength(1);
    await expect(page.locator('.statement__unread')).toContainText('SMUDGED SHOP');
  });

  test('explains a scan, a bank account statement and a file that is not a PDF', async ({ page }) => {
    const message = page.locator('.app-modal__message');
    const dismiss = () => page.getByRole('button', { name: 'OK' }).click();

    await upload(page, await pdf(page, '<svg width="80" height="80"><rect width="80" height="80"/></svg>'));
    await expect(message).toContainText('scan or photo');
    await dismiss();

    await upload(page, await pdf(page, table([['Date', 'Description', 'Withdrawals ($)', 'Deposits ($)', 'Balance ($)'], ['2 Jul', 'RENT', '900.00', '', '100.00']])));
    await expect(message).toContainText('bank account statement');
    await dismiss();

    await upload(page, Buffer.from('not a pdf'));
    await expect(message).toContainText('could not be opened');
    await dismiss();
    await expect(saved(page)).toHaveCount(0);
  });

  test('a password-protected statement asks for its password', async ({ page }) => {
    await upload(page, readFileSync(join(__dirname, 'fixtures', 'locked-statement.pdf')));
    const input = page.locator('.app-modal__input');
    await expect(input).toHaveAttribute('type', 'password');
    await input.fill('wrong');
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.app-modal__message')).toContainText('didn\'t work');
    await input.fill('sample');
    await page.getByRole('button', { name: 'OK' }).click();
    expect((await review(page))[0]).toBe('Jul 6, 2026 | CORNER STORE | Other | $5.00 | on');
  });

  test('rows that fail to save stay on screen to retry', async ({ page }) => {
    await upload(page, await pdf(page, JULY));
    await review(page);
    let calls = 0;
    await page.route('**/api/transactions', route => (route.request().method() === 'POST' && ++calls === 2 ? route.abort() : route.continue()));
    await page.getByRole('button', { name: 'Add 3 transactions' }).click();

    await expect(page.locator('.statement__error')).toContainText('1 transaction could not be saved');
    await page.getByRole('button', { name: 'Add 1 transaction' }).click();
    await expect(saved(page)).toHaveCount(3);
  });
});
