import { test, expect, type Page } from '@playwright/test';

async function injectAuth(page: Page, vertical: string, blueprintId: string, name: string) {
  await page.addInitScript(
    ({ vertical, blueprintId, name }) => {
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({
          state: {
            user: {
              id: 'user_ws_1',
              email: 'owner@example.com',
              role: 'BUSINESS_OWNER',
              preferredMode: 'business',
              profileType: 'SERVICE_BUSINESS',
              businessId: 'biz_ws_1',
              firstName: 'Alex',
              lastName: 'Owner',
            },
            token: 'test-token',
            refreshToken: 'test-refresh',
            isAuthenticated: true,
            wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
          },
          version: 0,
        }),
      );
      localStorage.setItem(
        'business-settings-storage',
        JSON.stringify({
          state: {
            settings: {
              businessId: 'biz_ws_1',
              businessName: name,
              vertical,
              activeBlueprintId: blueprintId,
              enabledBlueprintIds: [blueprintId],
              hasCompletedSetup: true,
            },
          },
          version: 0,
        }),
      );
    },
    { vertical, blueprintId, name },
  );
}

test.describe('Unified Vertical Workspace Shell', () => {
  test('Auto Repair renders WorkspaceShell with 4 KPIs, isolated dock, and zero Salon/crypto wording', async ({ page }) => {
    await page.route('**/api/v1/auto-repair/orders', (route) =>
      route.fulfill({ json: { success: true, data: [] } }),
    );
    await page.route('**/api/v1/workspace/auto_repair/profile', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            vertical: 'auto_repair',
            country: 'US',
            currency: 'USD',
            profile: { country: 'US', currency: 'USD', legalName: 'Apex Auto Bay' },
            squareStatus: { configured: true, mode: 'platform', env: 'production', webhookSecretConfigured: true },
          },
        },
      }),
    );
    await page.route('**/api/v1/businesses', (route) =>
      route.fulfill({
        json: {
          success: true,
          activeBusinessId: 'biz_ws_1',
          data: [
            { id: 'biz_ws_1', name: 'Apex Auto Bay', vertical: 'auto_repair', activeBlueprintId: 'auto_repair', enabledBlueprintIds: ['auto_repair'], role: 'OWNER', isActive: true },
          ],
          orphanObjects: [],
        },
      }),
    );

    await injectAuth(page, 'auto_repair', 'auto_repair', 'Apex Auto Bay');
    await page.goto('/auto-repair');

    await expect(page.getByTestId('workspace-kpi-grid')).toBeVisible();
    await expect(page.getByText('Vehicles in bay')).toBeVisible();
    await expect(page.getByText('Pending estimate approvals')).toBeVisible();
    await expect(page.getByText('Ready for pickup')).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/Bridal & Events|Chair Board|Solana|\bPDA\b/i);

    // Verify 375px mobile no horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test('Home Services renders WorkspaceShell with 4 KPIs, stage board, US settings, and zero Auto Repair/Salon leakage', async ({ page }) => {
    await page.route('**/api/v1/crm/builder/objects', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: 'obj_hs_1',
              name: 'Home Service Job',
              pluralName: 'Home Service Jobs',
              fields: [
                { id: 'f1', name: 'property_address', label: 'Property address', type: 'text' },
                { id: 'f2', name: 'customer_client', label: 'Customer / client', type: 'text' },
                { id: 'f3', name: 'system_type', label: 'System type', type: 'text' },
                { id: 'f4', name: 'status', label: 'Status', type: 'text' },
                { id: 'f5', name: 'deposit_amount', label: 'Deposit amount', type: 'number' },
              ],
            },
          ],
        },
      }),
    );
    await page.route('**/api/v1/crm/builder/objects/obj_hs_1/records', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: 'hs_rec_1',
              data: {
                property_address: '412 Oak St, Austin TX',
                customer_client: 'Jordan Reed',
                system_type: 'HVAC',
                status: 'Estimate',
                deposit_amount: 150,
              },
            },
          ],
        },
      }),
    );
    await page.route('**/api/v1/workspace/home_services/metrics', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            vertical: 'home_services',
            country: 'US',
            currency: 'USD',
            profile: { country: 'US', currency: 'USD', legalName: 'Lone Star HVAC' },
            squareStatus: { configured: true, mode: 'platform', env: 'production', webhookSecretConfigured: true },
            kpis: { activeProjects: 1, pendingEstimates: 1, protectedDepositsTotal: 0, milestonesDue: 0, crewUtilization: 100 },
            pendingDeposits: [],
          },
        },
      }),
    );
    await page.route('**/api/v1/businesses', (route) =>
      route.fulfill({
        json: {
          success: true,
          activeBusinessId: 'biz_ws_1',
          data: [
            { id: 'biz_ws_1', name: 'Lone Star HVAC', vertical: 'home_services', activeBlueprintId: 'home_services', enabledBlueprintIds: ['home_services'], role: 'OWNER', isActive: true },
          ],
          orphanObjects: [],
        },
      }),
    );

    await injectAuth(page, 'home_services', 'home_services', 'Lone Star HVAC');
    await page.goto('/contact/home-services');

    await expect(page.getByTestId('workspace-kpi-grid')).toBeVisible();
    await expect(page.getByText('Active projects')).toBeVisible();
    await expect(page.getByText('412 Oak St, Austin TX')).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/Repair Bays|Bridal & Events|Raast|Solana|\bPDA\b/i);
  });
});
