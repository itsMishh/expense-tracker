import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { addTransaction, PASSWORD, signUp } from './helpers';

const row = (page: Page, category: string) => page.locator('#budget-body tr').filter({ hasText: category });
const oldRow = (page: Page, category: string) =>
  page.locator('#old-budgets-body tr').filter({ has: page.getByRole('cell', { name: category, exact: true }) });

async function add(page: Page, category: string, limit: string, period = 'monthly'): Promise<void> {
  await page.selectOption('#input-category', category);
  await page.selectOption('#input-period', period);
  await page.fill('#input-limit', limit);
  await page.press('#input-limit', 'Enter');
  await expect(row(page, category)).toHaveCount(1);
}

async function logIn(page: Page, email: string): Promise<void> {
  await page.goto('/login.html');
  await page.fill('#input-email', email);
  await page.fill('#input-password', PASSWORD);
  await page.click('#btn-login');
  await expect(page).toHaveURL(/index\.html$/);
}

/** Puts budgets where the app kept them before it had a key per account. */
async function seedOldBudgets(page: Page, ...budgets: [category: string, limit: number, period: string][]): Promise<void> {
  await page.evaluate((list) => localStorage.setItem('ec_budgets', JSON.stringify(
    list.map(([category, limit, period], i) => ({ id: `bgt_${i}`, category, limit, period, createdAt: '2026-01-01T00:00:00Z' })),
  )), budgets);
  await page.reload();
}

const savedOldBudgets = (page: Page) => page.evaluate(() => localStorage.getItem('ec_budgets'));

/** One file's text from an .xlsx, which is a zip. */
function unzip(zip: Buffer, name: string): string {
  const entry = zip.lastIndexOf(name) - 46; // its record in the zip's directory
  const size = zip.readUInt32LE(entry + 20);
  const local = zip.readUInt32LE(entry + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const data = zip.subarray(start, start + size);
  return (zip.readUInt16LE(entry + 10) ? inflateRawSync(data) : data).toString();
}

test.describe('budget envelopes', () => {
  let email: string;

  test.beforeEach(async ({ page }) => {
    email = await signUp(page);
  });

  test('envelopes follow the account to another browser', async ({ page, browser }) => {
    await page.goto('/budget.html');
    await expect(page.locator('#empty-state')).toBeVisible();
    await add(page, 'Food', '500.50');
    await add(page, 'Transport', '80', 'weekly');
    await expect(page.locator('#budget-total')).toHaveText('$500.50');
    await expect(page.locator('#budget-total-weekly')).toHaveText('$80.00 this week');
    expect(await savedOldBudgets(page)).toBeNull();

    const other = await (await browser.newContext()).newPage();
    await logIn(other, email);
    await other.goto('/budget.html');
    await expect(row(other, 'Food')).toContainText('$500.50');
    await expect(row(other, 'Transport')).toContainText('Weekly');
    await expect(other.locator('#envelope-count')).toHaveText('2 envelopes');
    await other.context().close();
  });

  test('the bar turns orange at 75% and red at 100%', async ({ page }) => {
    await addTransaction(page, { description: 'Groceries', amount: '74', type: 'expense', category: 'Food' });
    await addTransaction(page, { description: 'Bus pass', amount: '75', type: 'expense', category: 'Transport' });
    await addTransaction(page, { description: 'Concert', amount: '120', type: 'expense', category: 'Entertainment' });
    await page.goto('/budget.html');
    for (const category of ['Food', 'Transport', 'Entertainment']) await add(page, category, '100');

    await expect(row(page, 'Food').locator('.pulse-bar__fill')).toHaveClass(/--ok/);
    await expect(row(page, 'Transport').locator('.pulse-bar__fill')).toHaveClass(/--warning/);
    await expect(row(page, 'Entertainment').locator('.pulse-bar__fill')).toHaveClass(/--over/);
    await expect(row(page, 'Entertainment')).toContainText('-$20.00');
    await expect(page.locator('#budget-spent')).toHaveText('$269.00');
    await expect(page.locator('#budget-remaining')).toHaveText('$31.00');
  });

  test.describe('in a week that spans two months', () => {
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(new Date('2031-07-02T12:00:00')); // Wednesday; the week began on Monday June 30
      await page.reload();
      await page.click('#filter-all'); // the dashboard opens on the current month only
      for (const [category, amount, date] of [
        ['Food', '100', '2031-06-29'], ['Food', '20', '2031-06-30'], ['Food', '5', '2031-07-06'], ['Food', '50', '2031-07-07'],
        ['Transport', '40', '2031-06-30'], ['Transport', '10', '2031-07-01'], ['Transport', '30', '2031-07-31'],
      ]) {
        await addTransaction(page, { description: `${category} ${date}`, amount, type: 'expense', category, date });
      }
      await page.goto('/budget.html');
    });

    test('a weekly envelope counts the whole week, a monthly one only its month', async ({ page }) => {
      await add(page, 'Food', '100', 'weekly');
      await add(page, 'Transport', '200');
      await expect(row(page, 'Food').locator('.col-period')).toHaveText('WeeklyJun 30 – Jul 6');
      await expect(row(page, 'Food').locator('.col-spent')).toHaveText('$25.00');
      await expect(row(page, 'Food').locator('.pulse-bar__fill')).toHaveClass(/--ok/);
      await expect(row(page, 'Transport').locator('.col-period')).toHaveText('MonthlyJul 1 – Jul 31');
      await expect(row(page, 'Transport').locator('.col-spent')).toHaveText('$40.00');

      await page.clock.setFixedTime(new Date('2031-07-06T23:00:00')); // Sunday, still the same week
      await page.reload();
      await expect(row(page, 'Food').locator('.col-spent')).toHaveText('$25.00');

      await page.clock.setFixedTime(new Date('2031-07-07T00:30:00')); // Monday, a new one
      await page.reload();
      await expect(row(page, 'Food').locator('.col-period')).toHaveText('WeeklyJul 7 – Jul 13');
      await expect(row(page, 'Food').locator('.col-spent')).toHaveText('$50.00');
      await expect(row(page, 'Transport').locator('.col-spent')).toHaveText('$40.00');
    });

    test('the cards keep weekly and monthly totals apart', async ({ page }) => {
      const card = async (id: string, value: string, period: string, weekly: string | null) => {
        await expect(page.locator(`#${id}`)).toHaveText(value);
        await expect(page.locator(`#${id}-period`)).toHaveText(period);
        if (weekly) await expect(page.locator(`#${id}-weekly`)).toHaveText(weekly);
        else await expect(page.locator(`#${id}-weekly`)).toBeHidden();
      };
      await add(page, 'Food', '20', 'weekly');
      await card('budget-total', '$20.00', 'This week', null);
      await card('budget-spent', '$25.00', 'This week', null);
      await card('budget-remaining', '-$5.00', 'This week', null);

      await add(page, 'Transport', '200');
      await card('budget-total', '$200.00', 'This month', '$20.00 this week');
      await card('budget-spent', '$40.00', 'This month', '$25.00 this week');
      await card('budget-remaining', '$160.00', 'This month', '-$5.00 this week');

      await page.getByRole('button', { name: 'Delete Food envelope' }).click();
      await card('budget-total', '$200.00', 'This month', null);
    });

    test('the Excel export has the same spending and dates as the page', async ({ page }) => {
      await add(page, 'Food', '100', 'weekly');
      await add(page, 'Transport', '200');

      const downloading = page.waitForEvent('download');
      await page.click('#btn-export');
      const download = await downloading;
      expect(download.suggestedFilename()).toBe('pennyso-budget-envelopes.xlsx');
      const sheet = unzip(await readFile(await download.path()), 'xl/worksheets/sheet1.xml');
      const cells = [...sheet.matchAll(/<c [^>]*><v>([^<]+)/g)].map(m => m[1]);
      const day = (iso: string) => String(Date.parse(iso) / 86_400_000 + 25_569); // Excel counts days from 1900
      expect(cells).toEqual([
        'Category', 'Period', 'From', 'To', 'Limit', 'Spent', 'Remaining',
        'Food', 'weekly', day('2031-06-30'), day('2031-07-06'), '100', '25', '75',
        'Transport', 'monthly', day('2031-07-01'), day('2031-07-31'), '200', '40', '160',
      ]);
    });
  });

  test('a limit can be edited, and another change does not discard the edit', async ({ page }) => {
    await page.goto('/budget.html');
    await add(page, 'Food', '500');
    await page.getByRole('button', { name: 'Edit Food envelope' }).click();
    const limit = page.locator('#budget-body').getByLabel('Limit');
    await expect(limit).toBeFocused();
    await limit.fill('0');
    await limit.press('Enter');
    await expect(page.locator('#entry-error-msg')).toContainText('greater than zero');

    await limit.fill('650');
    await add(page, 'Transport', '80');
    await expect(limit).toHaveValue('650');
    await page.locator('#budget-body').getByLabel('Period').selectOption('weekly');
    await limit.press('Enter');
    await expect(row(page, 'Food')).toContainText('$650.00');
    await page.reload();
    await expect(row(page, 'Food')).toContainText('$650.00');
    await expect(row(page, 'Food')).toContainText('Weekly');

    await page.getByRole('button', { name: 'Edit Food envelope' }).click();
    await limit.fill('1');
    await limit.press('Escape');
    await expect(row(page, 'Food')).toContainText('$650.00');
  });

  test('the limit has room to be edited on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/budget.html');
    await add(page, 'Food', '1000000');
    await page.getByRole('button', { name: 'Edit Food envelope' }).click();
    const box = await page.locator('#budget-body').getByLabel('Limit').boundingBox();
    expect(box!.width).toBeGreaterThan(120);
  });

  test('a deleted envelope can be brought back', async ({ page }) => {
    await page.goto('/budget.html');
    await add(page, 'Food', '500.50', 'weekly');
    await page.getByRole('button', { name: 'Delete Food envelope' }).click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(row(page, 'Food')).toContainText('$500.50');
    await page.reload();
    await expect(row(page, 'Food')).toContainText('Weekly');
  });

  test('a second envelope for a category is refused, also when another device added the first', async ({ page, browser }) => {
    await page.goto('/budget.html');
    await expect(page.locator('#empty-state')).toBeVisible();
    const other = await (await browser.newContext()).newPage();
    await logIn(other, email);
    await other.goto('/budget.html');
    await add(other, 'Food', '500');
    await other.context().close();

    await page.selectOption('#input-category', 'Food');
    await page.fill('#input-limit', '20');
    await page.click('#btn-add-budget');
    await expect(page.locator('#entry-error-msg')).toHaveText('Could not save: an envelope already exists for this category.');
    await expect(row(page, 'Food')).toContainText('$500.00'); // and the first one is now shown

    await page.click('#btn-add-budget');
    await expect(page.locator('#entry-error-msg')).toHaveText('An envelope already exists for Food.');
  });

  test('a failed load does not look like having no envelopes or no spending', async ({ page }) => {
    await page.goto('/budget.html');
    await add(page, 'Food', '500');

    await page.route('**/api/budgets', route => route.abort());
    await page.reload();
    await expect(page.locator('#budget-failed')).toBeVisible();
    await expect(page.locator('#budget-total')).toHaveText('—');
    await expect(page.locator('#empty-state')).toBeHidden();
    await expect(page.locator('#envelope-count')).toHaveText('');
    await page.click('#btn-export');
    await expect(page.locator('.app-toast--error').filter({ hasText: 'Could not export' })).toBeVisible();

    await page.unroute('**/api/budgets');
    await page.route('**/api/transactions', route => route.abort());
    await page.reload();
    await expect(row(page, 'Food')).toContainText('$500.00');
    await expect(row(page, 'Food').locator('.col-spent')).toHaveText('—');
    await expect(page.locator('#budget-spent')).toHaveText('—');
    await expect(page.locator('#breakdown-failed')).toBeVisible();
    await expect(page.locator('#breakdown-empty')).toBeHidden();
  });

  test('a failed add, edit or delete says so and changes nothing', async ({ page }) => {
    await page.goto('/budget.html');
    await add(page, 'Food', '500');
    await page.route('**/api/budgets**', route => route.request().method() === 'GET' ? route.fallback() : route.abort());
    await page.route('**/api/budgets/*', route => route.abort());

    await page.selectOption('#input-category', 'Transport');
    await page.fill('#input-limit', '80');
    await page.click('#btn-add-budget');
    await expect(page.locator('#entry-error-msg')).toContainText('Could not save');
    await expect(page.locator('#input-limit')).toHaveValue('80');

    await page.getByRole('button', { name: 'Delete Food envelope' }).click();
    await expect(page.locator('.app-toast--error')).toContainText('Could not delete Food');

    await page.getByRole('button', { name: 'Edit Food envelope' }).click();
    const limit = page.locator('#budget-body').getByLabel('Limit');
    await limit.fill('1');
    await limit.press('Enter');
    await expect(page.locator('#entry-error-msg')).toContainText('Could not save');
    await expect(limit).toHaveValue('1');

    await page.unrouteAll();
    await page.reload();
    await expect(page.locator('#budget-body tr')).toHaveCount(1);
    await expect(row(page, 'Food')).toContainText('$500.00');
  });

  test('on a shared browser, envelopes stay with the person who made them', async ({ page }) => {
    await page.goto('/budget.html');
    await add(page, 'Food', '500');
    await page.click('#btn-logout');
    await signUp(page);
    await page.goto('/budget.html');
    await expect(page.locator('#envelope-count')).toHaveText('0 envelopes');
    await expect(page.locator('#old-budgets')).toBeHidden();

    await page.click('#btn-logout');
    await logIn(page, email);
    await page.goto('/budget.html');
    await expect(row(page, 'Food')).toHaveCount(1);
  });

  test('an envelope added in one tab shows up in another', async ({ page, context }) => {
    await page.goto('/budget.html');
    const other = await context.newPage();
    await other.goto('/budget.html');
    await expect(other.locator('#envelope-count')).toHaveText('0 envelopes');
    await add(page, 'Food', '300');
    await expect(row(other, 'Food')).toHaveCount(1);
  });
});

test.describe('budgets saved only in this browser', () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
    await page.goto('/budget.html');
    await expect(page.locator('#empty-state')).toBeVisible();
  });

  test('they are shown, and added only when asked', async ({ page }) => {
    await seedOldBudgets(page, ['Food', 500.504, 'monthly'], ['Transport', 80, 'weekly']);
    await expect(oldRow(page, 'Food')).toContainText('Not in your account');
    await expect(page.locator('#empty-state')).toBeVisible();

    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(page.locator('#old-budgets')).toBeHidden();
    await expect(page.locator('.app-toast')).toContainText('2 budgets added to your account.');
    expect(await savedOldBudgets(page)).toBeNull();
    await page.reload();
    await expect(row(page, 'Food')).toContainText('$500.50');
    await expect(row(page, 'Transport')).toContainText('Weekly');
  });

  test('on a shared browser, each person can take only their own', async ({ page }) => {
    await seedOldBudgets(page, ['Food', 500, 'monthly'], ['Transport', 80, 'weekly']);
    await page.getByRole('button', { name: 'Add Food to my account' }).click();
    await expect(row(page, 'Food')).toHaveCount(1);
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(1);

    await page.click('#btn-logout');
    await signUp(page);
    await page.goto('/budget.html');
    await expect(oldRow(page, 'Transport')).toContainText('Not in your account');
    await expect(oldRow(page, 'Food')).toHaveCount(0);
  });

  test('budgets under the account\'s own key are offered too, and a copied one only once', async ({ page }) => {
    await page.evaluate(() => {
      const { email } = JSON.parse(localStorage.getItem('ec_auth_session')!);
      const budget = (id: string, category: string) => ({ id, category, limit: 80, period: 'monthly', createdAt: '2026-08-01T00:00:00Z' });
      localStorage.setItem(`ec_budgets:${email}`, JSON.stringify([budget('copied', 'Health'), budget('own', 'Food')]));
      localStorage.setItem('ec_budgets', JSON.stringify([budget('copied', 'Health')]));
    });
    await page.reload();
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(2);
    await expect(page.locator('#envelope-count')).toHaveText('0 envelopes');

    await page.getByRole('button', { name: 'Remove Health from this browser' }).click();
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(1);
    expect(await savedOldBudgets(page)).toBeNull();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(2);

    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(page.locator('#old-budgets')).toBeHidden();
    await expect(page.locator('#budget-body tr')).toHaveCount(2);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ec_budgets')))).toEqual([]);
  });

  test('looking at old budgets without answering leaves them for their owner', async ({ page }) => {
    await seedOldBudgets(page, ['Health', 80, 'monthly']);
    await expect(oldRow(page, 'Health')).toBeVisible();
    await page.click('#btn-logout');
    await signUp(page);
    await page.goto('/budget.html');
    await expect(oldRow(page, 'Health')).toContainText('Not in your account');
    await expect(page.locator('#envelope-count')).toHaveText('0 envelopes');
  });

  test('a different limit already in the account is kept, and the old one stays listed', async ({ page }) => {
    await add(page, 'Food', '650');
    await seedOldBudgets(page, ['Food', 500, 'monthly'], ['Transport', 80, 'weekly']);
    await expect(oldRow(page, 'Food')).toContainText('Your account already has Food at $650.00 monthly');

    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(row(page, 'Transport')).toHaveCount(1);
    await expect(row(page, 'Food')).toContainText('$650.00');
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(1);

    await page.getByRole('button', { name: 'Remove Food from this browser' }).click();
    await expect(page.locator('#old-budgets')).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(oldRow(page, 'Food')).toContainText('$500.00');
  });

  test('a failed move loses nothing, and trying again adds nothing twice', async ({ page }) => {
    await seedOldBudgets(page, ['Food', 500, 'monthly'], ['Transport', 80, 'weekly'], ['Health', 60, 'monthly']);
    await expect(oldRow(page, 'Health')).toBeVisible();

    // Food never arrives. Transport is saved, but the connection drops before the reply.
    await page.route('**/api/budgets', async route => {
      const body = route.request().postData() ?? '';
      if (body.includes('Transport')) await route.fetch();
      if (body.includes('Food') || body.includes('Transport')) await route.abort();
      else await route.fallback();
    });
    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(page.locator('#old-budgets-error')).toContainText('could not be saved and are still listed here');
    await expect(page.locator('#old-budgets-body tr')).toHaveCount(1);
    await expect(oldRow(page, 'Food')).toContainText('Not in your account');
    await expect(page.locator('#budget-body tr')).toHaveCount(2);

    await page.unrouteAll();
    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(page.locator('#old-budgets')).toBeHidden();
    await expect(page.locator('#budget-body tr')).toHaveCount(3);
  });

  test('with no connection everything stays in the browser', async ({ page }) => {
    await seedOldBudgets(page, ['Food', 500, 'monthly']);
    const before = await savedOldBudgets(page);
    await expect(oldRow(page, 'Food')).toBeVisible();
    await page.route('**/api/budgets', route => route.abort());
    await page.getByRole('button', { name: 'Add all to my account' }).click();
    await expect(page.locator('#old-budgets-error')).toContainText('Could not reach your account');
    expect(await savedOldBudgets(page)).toBe(before);
    await expect(oldRow(page, 'Food')).toBeVisible();
  });
});
