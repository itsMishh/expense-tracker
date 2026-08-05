import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the real Docker stack from docker-compose.yml —
 * nginx serving the compiled pages, the Spring Boot backend, and Postgres — not a
 * mocked API. That is the point: these exist to catch the wiring the backend tests
 * can't see (CSP blocking the API origin, a page's compiled JS never loading, the
 * session in localStorage, CORS).
 */
export default defineConfig({
  testDir: './tests/e2e',
  // Every spec signs up its own account, so nothing shares state and parallelism is safe.
  fullyParallel: true,
  // Capped deliberately: signup runs BCrypt twice (the hash plus the timing guard against
  // account enumeration), so a wide fan-out just queues on the backend's CPU and turns
  // slow responses into spurious assertion timeouts.
  workers: 3,
  expect: { timeout: 10_000 },
  // A failing assertion here should be a real defect, not a flaky retry that got lucky.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],

  use: {
    baseURL: 'http://localhost:5500',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],

  webServer: {
    command: 'bash scripts/e2e-stack.sh',
    url: 'http://localhost:5500/login.html',
    // Cold start builds two images and migrates two databases.
    timeout: 300_000,
    // Locally, keep whatever stack is already running instead of rebuilding it.
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
