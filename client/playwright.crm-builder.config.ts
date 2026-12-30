import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /crm-builder-second-apply\.spec\.ts|magic-link-copy\.spec\.ts|auto-repair-board\.spec\.ts|escrow-ui-invisible\.spec\.ts|salon-suite\.spec\.ts|salon-scheduling-live\.spec\.ts|salon-wa-templates\.spec\.ts|salon-a11y\.spec\.ts|salon-ux-redesign\.spec\.ts|salon-ux-screenshots\.spec\.ts|blueprint-isolation\.spec\.ts|multi-business\.spec\.ts/,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node ./node_modules/vite/bin/vite.js preview --port 4174 --host 127.0.0.1',
    url: 'http://127.0.0.1:4174/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});