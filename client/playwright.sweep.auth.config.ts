import { defineConfig } from '@playwright/test';

// Authenticated sweep: same route walker, but with the seeded session so the
// 270 auth-gated screens actually render instead of showing the sign-in guard.
export default defineConfig({
  testDir: './tests',
  testMatch: /contrast-sweep\.spec\.ts/,
  timeout: 90000,
  workers: 6,
  fullyParallel: false,
  retries: 0,
  reporter: [['json', { outputFile: 'test-results/sweep-auth.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
    storageState: 'playwright/.auth/sweep.json',
  },
});