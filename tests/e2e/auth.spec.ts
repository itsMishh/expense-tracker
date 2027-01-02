import { expect, test } from '@playwright/test';
import { PASSWORD, signUp, uniqueEmail } from './helpers';

test.describe('authentication', () => {
  test('a new account can sign up and lands on the dashboard', async ({ page }) => {
    const email = uniqueEmail();

    await page.goto('/signup.html');
    await page.fill('#input-email', email);
    await page.fill('#input-password', PASSWORD);
    await page.click('#btn-signup');

    await expect(page).toHaveURL(/index\.html$/);
    // An empty <tbody> has no box and counts as hidden, so assert on the table itself.
    await expect(page.locator('#transaction-table')).toBeVisible();
  });

  test('signing up with an email already taken shows the error inline', async ({ page }) => {
    const email = await signUp(page);
    // signup.html sends an authenticated visitor straight to the dashboard, so the
    // second attempt has to come from a signed-out browser to reach the form at all.
    await page.click('#btn-logout');

    await page.goto('/signup.html');
    await page.fill('#input-email', email);
    await page.fill('#input-password', PASSWORD);
    await page.click('#btn-signup');

    await expect(page.locator('#auth-error')).toBeVisible();
    await expect(page.locator('#auth-error')).toContainText('already registered');
    await expect(page).toHaveURL(/signup\.html$/);
  });

  test('a password under eight characters is rejected', async ({ page }) => {
    await page.goto('/signup.html');
    await page.fill('#input-email', uniqueEmail());
    await page.fill('#input-password', 'short');
    await page.click('#btn-signup');

    await expect(page.locator('#auth-error')).toContainText('at least 8 characters');
  });

  test('an existing account can log out and log back in', async ({ page }) => {
    const email = await signUp(page);

    await page.click('#btn-logout');
    await expect(page).toHaveURL(/login\.html$/);

    await page.fill('#input-email', email);
    await page.fill('#input-password', PASSWORD);
    await page.click('#btn-login');

    await expect(page).toHaveURL(/index\.html$/);
  });

  test('the wrong password shows an error and stays on the login page', async ({ page }) => {
    const email = await signUp(page);
    await page.click('#btn-logout');

    await page.fill('#input-email', email);
    await page.fill('#input-password', 'definitely-not-the-password');
    await page.click('#btn-login');

    await expect(page.locator('#auth-error')).toContainText('invalid email or password');
    await expect(page).toHaveURL(/login\.html$/);
  });

  test('a protected page bounces a signed-out visitor to login', async ({ page }) => {
    // requireAuth() runs before anything else on every protected page; if the compiled
    // module ever fails to load, the page would render its empty shell instead.
    await page.goto('/index.html');

    await expect(page).toHaveURL(/login\.html$/);
  });

  test('an already-authenticated visitor skips the login page', async ({ page }) => {
    await signUp(page);

    await page.goto('/login.html');

    await expect(page).toHaveURL(/index\.html$/);
  });

  test('a token the server no longer accepts sends the user to log in again', async ({ page }) => {
    const email = await signUp(page);
    // What an expired login looks like to the page: a stored session the API turns away.
    await page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('ec_auth_session')!);
      localStorage.setItem('ec_auth_session', JSON.stringify({ ...session, token: 'expired' }));
    });

    await page.reload();
    await expect(page).toHaveURL(/login\.html$/);

    await page.fill('#input-email', email);
    await page.fill('#input-password', PASSWORD);
    await page.click('#btn-login');
    await expect(page).toHaveURL(/index\.html$/);
  });
});
