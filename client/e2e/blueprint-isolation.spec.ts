import { test, expect } from '@playwright/test';

test.describe('blueprint/vertical isolation', () => {
  test('salon active nav hides repair items', async ({ page }) => {
    await page.goto('/contact');
    await expect(page.getByRole('link', { name: 'Repair Bays' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Service Dispatch' })).toHaveCount(0);
  });

  test('auto repair active nav hides salon items', async ({ page }) => {
    await page.goto('/contact');
    await expect(page.getByRole('link', { name: /Bridal|Waitlist|Stylists/ })).toHaveCount(0);
  });

  test('inactive vertical URL shows a pack-activation guard', async ({ page }) => {
    await page.goto('/auto-repair');
    await expect(page.getByText(/not the active pack|This pack is not active/i)).toBeVisible();
  });

  test('switching pack updates nav immediately', async ({ page }) => {
    await page.goto('/contact/settings');
    await page.getByRole('combobox').selectOption('auto_repair');
    await page.getByRole('button', { name: 'Apply' }).click();
    await page.goto('/contact');
    await expect(page.getByRole('link', { name: 'Repair Bays' })).toBeVisible();
  });
});