import { defineConfig } from '@playwright/test';

// Contrast spec against an already-built preview (no dev server, no auth).
export default defineConfig({
  testDir: './tests',
  testMatch: 'contrast.spec.ts',
  fullyParallel: false,
  use: {
    baseURL: 'http://127.0.0.1:4174',
  },
  reporter: [['list']],
});