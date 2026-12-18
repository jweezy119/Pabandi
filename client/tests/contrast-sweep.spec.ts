import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPage, exercisePage, type ContrastResult } from './contrast-audit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const routes: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'routes.json'), 'utf8'));
const reportsDir = process.env.CONTRAST_REPORTS_DIR
  ? path.resolve(process.env.CONTRAST_REPORTS_DIR)
  : path.join(__dirname, 'reports');
const summaryFile = process.env.CONTRAST_SUMMARY
  ? path.resolve(process.env.CONTRAST_SUMMARY)
  : path.join(reportsDir, 'summary.json');

type RouteReport = {
  route: string;
  status: number | null;
  title: string;
  gated: boolean;
  checked: number;
  unverified: number;
  textNodes: number;
  failures: ContrastResult['failures'];
  pageErrors: string[];
};

test.describe('full route contrast sweep', () => {
  for (const route of routes) {
    test(`contrast ${route}`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(String(error)));

      let status: number | null = null;
      try {
        const response = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 20000 });
        status = response?.status() ?? null;
      } catch {
        status = null;
      }

      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(400);
      await exercisePage(page);

      const result = await auditPage(page);
      const bodyText = await page.locator('body').innerText().catch(() => '');
      const gated = /sign in|log in|create account|authentication required/i.test(bodyText);

      const report: RouteReport = {
        route,
        status,
        title: await page.title().catch(() => ''),
        gated,
        checked: result.checked,
        unverified: result.unverified,
        textNodes: result.textNodes,
        failures: result.failures.slice(0, 50),
        pageErrors: pageErrors.slice(0, 5),
      };

      fs.mkdirSync(reportsDir, { recursive: true });
      const file = path.join(reportsDir, `${Buffer.from(route).toString('base64url').replace(/[^a-zA-Z0-9_-]/g, '')}.json`);
      fs.writeFileSync(file, JSON.stringify(report, null, 1));

      expect(
        result.failures,
        `contrast failures on ${route}:\n${result.failures
          .map((f) => `${f.ratio}:1 (${f.color} on ${f.background}) "${f.text}"`)
          .join('\n')}`,
      ).toEqual([]);
    }, { timeout: 60000 });
  }

  test.afterAll(() => {
    const files = fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter((f) => f.endsWith('.json')) : [];
    const reports: RouteReport[] = files.map((file) => JSON.parse(fs.readFileSync(path.join(reportsDir, file), 'utf8')));
    const failing = reports.filter((r) => (r.failures ?? []).length > 0);
    const gated = reports.filter((r) => r.gated);
    const summary = {
      routes: reports.length,
      failingRoutes: failing.length,
      gatedRoutes: gated.length,
      totalFailures: failing.reduce((n, r) => n + r.failures.length, 0),
      byRoute: failing.map((r) => ({ route: r.route, failures: r.failures.length, gated: r.gated, first: r.failures.slice(0, 3) })),
    };
    fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 1));
    console.log(`\nContrast sweep: ${reports.length} routes, ${failing.length} failing, ${gated.length} gated, ${summary.totalFailures} failures`);
    if (failing.length) {
      console.log(failing.slice(0, 40).map((r) => `  ${r.route} — ${r.failures.length} failures`).join('\n'));
    }
  });
});