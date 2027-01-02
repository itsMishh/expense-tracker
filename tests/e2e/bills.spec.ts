import { expect, test, type Page } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

/** The browser's date is fixed, so "due in N days" doesn't depend on when the tests run. */
const setToday = (page: Page, day: string) => page.clock.setFixedTime(new Date(`${day}T12:00:00`));

const row = (page: Page, name: string) => page.locator('#bills-body tr').filter({ hasText: name });
const paid = (page: Page, name: string, month = 'February') => page.getByLabel(`${name} paid for ${month}`, { exact: true });

async function add(page: Page, name: string, day: string, amount: string): Promise<void> {
  await page.fill('#bills-name', name);
  await page.fill('#bills-day', day);
  await page.fill('#bills-amount', amount);
  await page.press('#bills-amount', 'Enter');
  await expect(row(page, name)).toHaveCount(1);
}

async function addIncome(page: Page, amount: string, date: string): Promise<void> {
  await page.goto('/index.html');
  await page.fill('#input-desc', 'Pay');
  await page.fill('#input-amount', amount);
  await page.selectOption('#input-type', 'income');
  await page.fill('#input-date', date);
  await page.click('#btn-add');
  await expect(page.locator('#transaction-body')).toContainText('Pay');
}

test.describe('fixed monthly bills', () => {
  test.beforeEach(async ({ page }) => {
    await setToday(page, '2031-02-10');
    await signUp(page);
    await page.click('.nav__links >> text=Bills');
    await expect(page.locator('#overview-total')).toHaveText('$0.00');
  });

  test('bills are listed by what needs paying first, with the totals', async ({ page }) => {
    await expect(page.locator('#bills-empty')).toBeVisible();
    await add(page, 'Gym', '31', '40.10'); // February has 28 days
    await add(page, 'Phone', '10', '65.20');
    await add(page, 'Internet', '11', '80');
    await add(page, 'Rent', '1', '1500');
    await page.reload();

    await expect(page.locator('#bills-body .bills__name')).toHaveText(['Rent', 'Phone', 'Internet', 'Gym']);
    await expect(row(page, 'Rent')).toContainText('Feb 1 has passed, not ticked as paid');
    await expect(row(page, 'Phone')).toContainText('Due today, Feb 10');
    await expect(row(page, 'Internet')).toContainText('Due tomorrow, Feb 11');
    await expect(row(page, 'Gym')).toContainText('Due in 18 days, Feb 28');
    await expect(page.locator('#overview-total')).toHaveText('$1,685.30');
    await expect(page.locator('#overview-unpaid')).toHaveText('$1,685.30');
    await expect(page.locator('#bills-empty')).toBeHidden();
  });

  test('ticking a bill lowers what is still to pay, adds no expense, and can be undone', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await add(page, 'Phone', '15', '65');

    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$65.00');
    await expect(paid(page, 'Rent')).toBeFocused();
    await page.reload();
    await expect(paid(page, 'Rent')).toBeChecked();
    await expect(row(page, 'Rent')).toContainText('Paid. Next one is Mar 1');
    await expect(page.locator('#bills-body .bills__name')).toHaveText(['Phone', 'Rent']);
    await expect(page.locator('#overview-total')).toHaveText('$1,565.00');

    await page.goto('/expenses.html');
    await expect(page.locator('#transaction-count')).toContainText('0');
    await page.goto('/bills.html');
    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$1,565.00');
  });

  test('a new month starts unticked, and an unticked last month is pointed out', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await add(page, 'Phone', '15', '65');
    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$65.00');

    await setToday(page, '2031-03-01');
    await page.reload();
    await expect(page.locator('#overview-unpaid')).toHaveText('$1,565.00');
    await expect(paid(page, 'Rent', 'March')).not.toBeChecked();
    await expect(row(page, 'Rent')).not.toContainText('never ticked');
    await expect(row(page, 'Phone')).toContainText('February was never ticked.');

    await page.getByRole('button', { name: 'Tick Phone as paid for February' }).click();
    await expect(row(page, 'Phone')).not.toContainText('never ticked');
    await expect(paid(page, 'Phone', 'March')).not.toBeChecked();
  });

  test('a bill added today is not blamed for last month', async ({ page }) => {
    await page.clock.setFixedTime(new Date()); // the server dates the bill with the real time
    await page.reload();
    await add(page, 'Rent', '31', '1500');
    await expect(row(page, 'Rent')).not.toContainText('never ticked');
  });

  test('what is left after bills shows the sum behind it', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await expect(page.locator('#overview-left')).toHaveText('—');
    await expect(page.locator('#overview-left-sub')).toContainText('No income added for February yet');

    await addIncome(page, '1200.50', '2031-02-05');
    await addIncome(page, '900', '2031-01-05'); // another month, so not counted
    await page.goto('/bills.html');
    await expect(page.locator('#overview-left')).toHaveText('-$299.50');
    await expect(page.locator('#overview-left-sub')).toContainText('$1,200.50 income in February − $1,500.00 all bills');
  });

  test('ticking one bill does not discard an edit to another', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await add(page, 'Phone', '15', '65');

    await page.getByRole('button', { name: 'Edit: Phone' }).click();
    const amount = page.locator('#bills-body').getByLabel('Amount');
    await expect(amount).toBeFocused();
    await amount.fill('70');
    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$65.00');
    await expect(amount).toHaveValue('70');
    await amount.press('Enter');
    await expect(page.locator('#overview-unpaid')).toHaveText('$70.00');

    await page.getByRole('button', { name: 'Edit: Phone' }).click();
    await amount.fill('1');
    await amount.press('Escape');
    await expect(row(page, 'Phone')).toContainText('$70.00');
  });

  test('a deleted bill comes back with its tick', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$0.00');
    await page.getByRole('button', { name: 'Delete: Rent' }).click();
    await expect(page.locator('#bills-empty')).toBeVisible();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(paid(page, 'Rent')).toBeChecked();
  });

  test('a missing name, day or amount is explained', async ({ page }) => {
    await page.click('#bills-add');
    await expect(page.locator('#bills-error')).toHaveText('Give it a name.');
    await page.fill('#bills-name', 'Rent');
    await page.fill('#bills-day', '32');
    await page.click('#bills-add');
    await expect(page.locator('#bills-error')).toContainText('from 1 to 31');
    await page.fill('#bills-day', '1');
    await page.click('#bills-add');
    await expect(page.locator('#bills-error')).toHaveText('Enter an amount above zero.');
  });

  test('the dashboard shows what is still to pay and the next bill', async ({ page }) => {
    const line = page.locator('#bills-line');
    await page.goto('/index.html');
    await expect(line).toContainText('Add your monthly bills');
    await line.click();
    await add(page, 'Rent', '1', '1500');
    await add(page, 'Phone', '15', '65');

    await page.goto('/index.html');
    await expect(line).toContainText('Bills $1,565.00 still to pay in February');
    await expect(line).toContainText('Rent: Feb 1 has passed, not ticked');
    await expect(line).toContainText('Next: Phone $65.00, due in 5 days');

    await line.click();
    await paid(page, 'Rent').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$65.00');
    await paid(page, 'Phone').click();
    await expect(page.locator('#overview-unpaid')).toHaveText('$0.00');
    await page.goto('/index.html');
    await expect(line).toContainText('Bills all paid for February');
    await expect(line).toContainText('Next: Rent $1,500.00, due in 19 days');
  });

  test('a failed load does not look like having no bills', async ({ page }) => {
    await page.route('**/api/bills', route => route.abort());
    await page.reload();
    await expect(page.locator('#bills-failed')).toBeVisible();
    await expect(page.locator('#overview-total')).toHaveText('—');
    await expect(page.locator('#bills-empty')).toBeHidden();
    await page.goto('/index.html');
    await expect(page.locator('#bills-line')).toContainText('could not be loaded');
  });

  test('a tick that could not be saved is taken back', async ({ page }) => {
    await add(page, 'Rent', '1', '1500');
    await page.route('**/payments/**', route => route.abort());
    await paid(page, 'Rent').click();
    await expect(page.locator('.app-toast--error')).toContainText('Could not save that for Rent');
    await expect(paid(page, 'Rent')).not.toBeChecked();
    await expect(page.locator('#overview-unpaid')).toHaveText('$1,500.00');
  });

  test('another person\'s bills are never shown', async ({ page }) => {
    await add(page, 'Secret subscription', '3', '10');
    await page.click('#btn-logout');
    await signUp(page, uniqueEmail());
    await page.goto('/bills.html');
    await expect(page.locator('#bills-empty')).toBeVisible();
    await expect(row(page, 'Secret subscription')).toHaveCount(0);
  });
});
