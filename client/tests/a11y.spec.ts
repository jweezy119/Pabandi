import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'module';
import { exercisePage } from './contrast-audit';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const routes: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'routes.json'), 'utf8'));
const reportsDir = process.env.A11Y_REPORTS_DIR
  ? path.resolve(process.env.A11Y_REPORTS_DIR)
  : path.join(__dirname, 'reports-a11y');

type Violation = {
  id: string;
  impact: string | null;
  help: string;
  nodes: number;
  targets: string[];
  summary: string[];
};

type RouteReport = {
  route: string;
  status: number | null;
  title: string;
  gated: boolean;
  violations: Violation[];
  serious: Violation[];
};

test.describe('accessibility sweep', () => {
  const reportPath = (route: string) =>
    path.join(reportsDir, `${Buffer.from(route).toString('base64url').replace(/[^a-zA-Z0-9_-]/g, '')}.json`);

  for (const route of routes) {
    test(`a11y ${route}`, async ({ page }) => {
      if (process.env.A11Y_RESUME === '1' && fs.existsSync(reportPath(route))) test.skip();
      let status: number | null = null;
      try {
        const response = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 20000 });
        status = response?.status() ?? null;
      } catch {
        status = null;
      }

      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(300);
      await exercisePage(page);

      await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const violations = await page.evaluate(async () => {
        const run = await (window as any).axe.run(document, { resultTypes: ['violations'] });
        return (run.violations || []).map((v: any) => ({
          id: v.id,
          impact: v.impact ?? null,
          help: v.help,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 3).map((n: any) => n.target),
          summary: (v.failureSummary || []).slice(0, 2),
        }));
      });

      const bodyText = await page.locator('body').innerText().catch(() => '');
      const gated = /sign in|log in|create account|authentication required/i.test(bodyText);

      const report: RouteReport = { route, status, title: await page.title().catch(() => ''), gated, violations };
      const serious = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      report.serious = serious;

      fs.mkdirSync(reportsDir, { recursive: true });
      const file = path.join(reportsDir, `${Buffer.from(route).toString('base64url').replace(/[^a-zA-Z0-9_-]/g, '')}.json`);
      fs.writeFileSync(file, JSON.stringify(report, null, 1));

      if (process.env.A11Y_STRICT === '1') {
        expect(
          serious,
          `accessibility violations on ${route}:\n${serious
            .map((v) => `${v.impact} ${v.id} (${v.nodes} nodes) — ${v.help}`)
            .join('\n')}`,
        ).toEqual([]);
      }
    }, { timeout: 90000 });
  }

  test.afterAll(() => {
    const files = fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter((f) => f.endsWith('.json')) : [];
    const reports: RouteReport[] = files.map((file) => JSON.parse(fs.readFileSync(path.join(reportsDir, file), 'utf8')));
    const failing = reports.filter((r) => r.serious.length > 0);
    const byRule: Record<string, number> = {};
    for (const report of reports) {
      for (const v of report.violations) byRule[v.id] = (byRule[v.id] ?? 0) + 1;
    }
    const summary = {
      routes: reports.length,
      failingRoutes: failing.length,
      totalViolations: reports.reduce((n, r) => n + r.violations.length, 0),
      seriousViolations: reports.reduce((n, r) => n + r.serious.length, 0),
      gatedRoutes: reports.filter((r) => r.gated).length,
      byRule: Object.entries(byRule).sort((a, b) => b[1] - a[1]).slice(0, 30),
      failing: failing.slice(0, 40).map((r) => ({ route: r.route, serious: r.serious.length, all: r.violations.length })),
    };
    fs.writeFileSync(path.join(reportsDir, 'summary.json'), JSON.stringify(summary, null, 1));
    console.log(`\nA11y sweep: ${reports.length} routes, ${failing.length} with serious violations, ${summary.totalViolations} violations total`);
  });
});