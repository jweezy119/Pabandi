import { test, expect } from '@playwright/test';
import { auditPage, exercisePage } from './contrast-audit';

/**
 * Regression guard for the shared shell and public marketing routes.
 * The full sweep (`contrast-sweep.spec.ts`) covers every route in App.tsx.
 */
test.describe('readable text', () => {
  for (const path of ['/', '/agents']) {
    test(`${path} meets WCAG AA for text`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await exercisePage(page);
      const { failures, checked, unverified, textNodes } = await auditPage(page);
      expect(
        failures,
        `contrast failures on ${path}:\n${failures
          .map((f) => `${f.ratio}:1 (${f.color} on ${f.background}) "${f.text}"`)
          .join('\n')}`,
      ).toEqual([]);
      // The walker must see the page's text; gradient backgrounds are skipped
      // rather than guessed, so verified + skipped should account for all of it.
      expect(checked + unverified).toBe(textNodes);
    });
  }
});