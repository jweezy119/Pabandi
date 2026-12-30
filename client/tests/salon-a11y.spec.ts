import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AXE_SOURCE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

async function runAxe(page: import('@playwright/test').Page) {
  await page.evaluate(AXE_SOURCE);
  return page.evaluate(async () => {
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
}

test.describe('salon a11y', () => {
  for (const route of ['/salon', '/contact/salon/login']) {
    test(`axe ${route} light`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);
      await expect(page.locator('main').first()).toBeVisible();
      await page.waitForTimeout(250);
      expect(await runAxe(page)).toEqual([]);
    });

    test(`axe ${route} dark`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /Switch to dark mode/ }).click();
      await page.waitForTimeout(500);
      expect(await runAxe(page)).toEqual([]);
    });
  }
});