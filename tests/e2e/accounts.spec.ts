import { expect, test, type Page } from '@playwright/test';
import { signUp, uniqueEmail } from './helpers';

type Table = 'assets' | 'debts';

async function add(page: Page, table: Table, name: string, type: string, balance: string): Promise<void> {
  await page.fill(`#${table}-name`, name);
  await page.fill(`#${table}-type`, type);
  await page.fill(`#${table}-balance`, balance);
  await page.press(`#${table}-balance`, 'Enter');
  await expect(row(page, table, name)).toHaveCount(1);
}

const row = (page: Page, table: Table, name: string) => page.locator(`#${table}-body tr`).filter({ hasText: name });

test.describe('accounts and debts', () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
    await page.click('.nav__links >> text=Accounts');
    await expect(page.locator('#overview-net')).toHaveText('$0.00');
  });

  test('accounts and debts of any type add up to a net worth that is saved', async ({ page }) => {
    await expect(page.locator('#assets-empty')).toBeVisible();
    await expect(page.locator('#debts-empty')).toBeVisible();

    await add(page, 'assets', 'Main chequing', 'Chequing', '1500.10');
    await add(page, 'assets', 'Long-term', 'TFSA', '8000.20');
    await add(page, 'assets', 'Coin jar', 'Pocket change', '60'); // a type not on the list
    await add(page, 'debts', 'Hatchback', 'Auto loan', '12000');
    await page.reload();

    await expect(page.locator('#overview-have')).toHaveText('$9,560.30');
    await expect(page.locator('#overview-owe')).toHaveText('$12,000.00');
    await expect(page.locator('#overview-net')).toHaveText('-$2,439.70');
    await expect(page.locator('#overview-net')).toHaveClass(/value--negative/);
    await expect(page.locator('#assets-count')).toHaveText('3 accounts, $9,560.30');
    await expect(page.locator('#debts-count')).toHaveText('1 debt, $12,000.00');
    await expect(page.locator('#assets-empty')).toBeHidden();
    await expect(row(page, 'assets', 'Coin jar')).toContainText('Pocket change');
  });

  test('a balance can be updated, or the change cancelled', async ({ page }) => {
    await add(page, 'debts', 'Visa', 'Credit card', '900');

    await row(page, 'debts', 'Visa').getByRole('button', { name: 'Edit: Visa' }).click();
    const balance = page.locator('#debts-body').getByLabel('Owed');
    await expect(balance).toBeFocused();
    await balance.fill('1');
    await balance.press('Escape');
    await expect(row(page, 'debts', 'Visa')).toContainText('$900.00');

    await page.getByRole('button', { name: 'Edit: Visa' }).click();
    await balance.fill('350.75');
    await balance.press('Enter');
    await expect(page.locator('#overview-owe')).toHaveText('$350.75');
  });

  test('a deleted account can be brought back', async ({ page }) => {
    await add(page, 'assets', 'Wallet', 'Cash', '45');
    await page.getByRole('button', { name: 'Delete: Wallet' }).click();
    await expect(page.locator('#overview-net')).toHaveText('$0.00');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(row(page, 'assets', 'Wallet')).toContainText('$45.00');
  });

  test('a missing name or balance is explained next to the table', async ({ page }) => {
    await page.click('#debts-add');
    await expect(page.locator('#debts-error')).toHaveText('Give it a name.');
    await page.fill('#debts-name', 'Loan');
    await page.click('#debts-add');
    await expect(page.locator('#debts-error')).toHaveText('Enter the balance as a number.');
    await expect(page.locator('#assets-error')).toBeHidden();
  });

  test('the dashboard shows the same net worth', async ({ page }) => {
    await page.goto('/index.html');
    await expect(page.locator('#net-worth')).toContainText('Add your accounts and debts');
    await page.click('#net-worth');
    await add(page, 'assets', 'Savings', 'Savings', '700');
    await add(page, 'debts', 'Visa', 'Credit card', '200');

    await page.goto('/index.html');
    await expect(page.locator('#net-worth')).toContainText('Net worth $500.00');
    await expect(page.locator('#net-worth')).toContainText('You owe $200.00');
  });

  test('a failed load does not look like having nothing', async ({ page }) => {
    await page.route('**/api/accounts', route => route.abort());
    await page.reload();
    await expect(page.locator('.app-toast--error')).toContainText('Could not load your accounts');
    await expect(page.locator('#overview-net')).toHaveText('—');
    await expect(page.locator('#assets-empty')).toBeHidden();
  });

  test('another person\'s accounts are never shown', async ({ page }) => {
    await add(page, 'assets', 'Private stash', 'Cash', '10');
    await page.click('#btn-logout');
    await signUp(page, uniqueEmail());
    await page.goto('/accounts.html');
    await expect(page.locator('#overview-net')).toHaveText('$0.00');
    await expect(row(page, 'assets', 'Private stash')).toHaveCount(0);
  });
});
