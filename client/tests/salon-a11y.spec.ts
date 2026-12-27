import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test.describe('salon a11y', () => {
  for (const route of ['/salon', '/contact/salon/login']) {
    test(`axe ${route} light`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);
      await page.waitForTimeout(500);
      await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const violations = await page.evaluate(async () => {
        const run = await (window as any).axe.run(document, { resultTypes: ['violations'] });
        return (run.violations || []).map((v: any) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n: any) => n.target),
          summary: (v.failureSummary || []).slice(0, 2),
          html: v.nodes.slice(0, 2).map((n: any) => n.html),
        }));
      });
      expect(violations).toEqual([]);
    });

    test(`axe ${route} dark`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /Switch to dark mode/ }).click();
      await page.waitForTimeout(500);
      await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const violations = await page.evaluate(async () => {
        const run = await (window as any).axe.run(document, { resultTypes: ['violations'] });
        return (run.violations || []).map((v: any) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n: any) => n.target),
          summary: (v.failureSummary || []).slice(0, 2),
          html: v.nodes.slice(0, 2).map((n: any) => n.html),
        }));
      });
      expect(violations).toEqual([]);
    });
  }
});