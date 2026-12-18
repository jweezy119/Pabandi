import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /contrast-sweep\.spec\.ts/,
  timeout: 90000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 6,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/sweep.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'off',
    screenshot: 'off',
    // The app is a PWA; let the audit read the current build instead of a
    // service-worker precache from before the fix.
    serviceWorkers: 'block',
  },
});