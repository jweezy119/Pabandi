import { test, expect } from '@playwright/test';
import { auditPage } from './contrast-audit';

test.describe('agent console keys & audit', () => {
  test('creates a key, loads its empty log, meets contrast, and revokes it', async ({ page }) => {
    await page.goto('/agents/console', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.getByRole('button', { name: 'Keys & audit' }).click();
    await expect(page.getByRole('heading', { name: /Agent keys/ })).toBeVisible();

    const name = `UI Test ${Date.now()}`;
    await page.locator('#key-name').fill(name);
    await page.getByRole('button', { name: 'Create key' }).click();

    const callout = page.getByRole('status');
    await expect(callout).toContainText('Key created — copy it now');
    await expect(callout.locator('code')).toContainText('pab_live_');
    await expect(page.getByText('No actions logged for this key yet')).toBeVisible();

    const row = page.locator('tr', { hasText: name });
    await expect(row).toBeVisible();

    const result = await auditPage(page);
    expect(
      result.failures,
      `contrast failures in keys/audit panel:\n${result.failures
        .map((f) => `${f.ratio}:1 (${f.color} on ${f.background}) "${f.text}"`)
        .join('\n')}`,
    ).toEqual([]);

    await row.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.locator('tr', { hasText: name })).toHaveCount(0);
  });
});