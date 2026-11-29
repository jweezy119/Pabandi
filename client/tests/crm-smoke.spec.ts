import { test, expect } from '@playwright/test';

/**
 * Lightweight smoke coverage for the surfaces a business owner reaches first.
 * Authenticated CRM flows stay in the integration suite; these tests only
 * assert that the public entry points render and navigate.
 */
test('landing page renders the Pabandi pitch', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toContainText('Pabandi');
});

test('login page renders the sign-in form', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('body')).toContainText(/sign in|log in/i);
});

test('protected CRM route redirects an anonymous visitor', async ({ page }) => {
  await page.goto('/contact/clients');
  await page.waitForURL(/\/(login|me|onboarding)/);
  expect(page.url()).not.toContain('/contact/clients');
});
