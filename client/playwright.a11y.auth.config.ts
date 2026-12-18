import { defineConfig } from '@playwright/test';

// Authenticated accessibility sweep: same axe pass with the seeded session so
// gated screens render instead of the sign-in guard.
export default defineConfig({
  testDir: './tests',
  testMatch: /a11y\.spec\.ts/,
  timeout: 120000,
  workers: 6,
  fullyParallel: false,
  retries: 0,
  reporter: [['json', { outputFile: 'test-results/a11y-auth.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
    storageState: 'playwright/.auth/sweep.json',
  },
});