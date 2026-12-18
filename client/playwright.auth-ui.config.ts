import { defineConfig } from '@playwright/test';

// Focused UI test for the agent console's key + audit panel, with the seeded
// user session from the registration flow.
export default defineConfig({
  testDir: './tests',
  testMatch: /audit-panel\.spec\.ts/,
  timeout: 60000,
  workers: 1,
  retries: 0,
  reporter: [['line']],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
    storageState: 'playwright/.auth/sweep.json',
  },
});