import { defineConfig } from '@playwright/test';

// Accessibility sweep over every public route. Reports all axe violations;
// set A11Y_STRICT=1 to fail on critical/serious impacts.
export default defineConfig({
  testDir: './tests',
  testMatch: /a11y\.spec\.ts/,
  timeout: 120000,
  workers: 6,
  fullyParallel: false,
  retries: 0,
  reporter: [['json', { outputFile: 'test-results/a11y.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
  },
});