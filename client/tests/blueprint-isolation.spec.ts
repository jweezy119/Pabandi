import { test, expect, type Page } from '@playwright/test';

const MIXED_PACK_OBJECTS = [
  {
    id: 'obj_repair',
    name: 'Repair Order',
    pluralName: 'Repair Orders',
    icon: '🔧',
    color: '#C98A5A',
    blueprintId: 'auto_repair',
    fields: [],
  },
  {
    id: 'obj_bridal',
    name: 'Bridal / Event',
    pluralName: 'Bridal & Events',
    icon: '👰',
    color: '#B98AA8',
    description: 'Salon & Beauty vertical object.',
    blueprintId: 'salon',
    fields: [],
  },
  {
    id: 'obj_stylists',
    name: 'Stylist / Chair',
    pluralName: 'Stylists & Chairs',
    icon: '💇',
    color: '#8A9A7B',
    description: 'Salon & Beauty vertical object.',
    blueprintId: 'salon',
    fields: [],
  },
  {
    id: 'obj_custom',
    name: 'Warranty Claim',
    pluralName: 'Warranty Claims',
    icon: '📋',
    color: '#7C9A8B',
    blueprintId: null,
    fields: [],
  },
];

async function injectOwnerAuth(page: Page, packState?: {
  vertical: string | null;
  activeBlueprintId?: string | null;
  enabledBlueprintIds?: string[];
}) {
  await page.addInitScript((initialPack) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'user_1', exp }))}.sig`;
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_1',
            email: 'owner@pabandi.test',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_1',
            firstName: 'Pack',
            lastName: 'Owner',
          },
          token,
          refreshToken: 'test-refresh',
          isAuthenticated: true,
          wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
        },
        version: 0,
      }),
    );

    if (initialPack) {
      localStorage.setItem(
        'business-settings-storage',
        JSON.stringify({
          state: {
            settings: {
              businessId: 'biz_1',
              vertical: initialPack.vertical,
              activeBlueprintId: initialPack.activeBlueprintId ?? initialPack.vertical,
              enabledBlueprintIds:
                initialPack.enabledBlueprintIds ??
                (initialPack.vertical ? [initialPack.vertical] : []),
              activePacks:
                initialPack.enabledBlueprintIds ??
                (initialPack.vertical ? [initialPack.vertical] : []),
              enabledModules: ['contact', 'booking'],
              enabledFeatures: {
                contact: ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'],
              },
              customFields: {},
              pipelineStages: [],
              dashboardLayout: [],
              hideAdvancedByDefault: true,
              hasCompletedSetup: true,
            },
          },
          version: 0,
        }),
      );
    }
  }, packState);
}

async function mockWorkspaceApis(
  page: Page,
  serverSettings: {
    businessId?: string;
    vertical?: string | null;
    activeBlueprintId?: string | null;
    enabledBlueprintIds?: string[];
  },
) {
  let currentSettings = {
    businessId: 'biz_1',
    vertical: serverSettings.vertical ?? null,
    activeBlueprintId: serverSettings.activeBlueprintId ?? null,
    enabledBlueprintIds: serverSettings.enabledBlueprintIds ?? [],
    activePacks: serverSettings.enabledBlueprintIds ?? [],
  };

  await page.route('**/api/v1/settings/config', (route) =>
    route.fulfill({ json: currentSettings }),
  );

  await page.route('**/api/v1/crm/builder/objects*', (route) =>
    route.fulfill({ json: { success: true, data: MIXED_PACK_OBJECTS } }),
  );

  await page.route('**/api/v1/businesses/biz_1/blueprint', async (route) => {
    const body = route.request().postDataJSON() as { blueprintId: string; mode?: 'replace' | 'add' };
    const nextEnabled =
      body.mode === 'add' && !currentSettings.enabledBlueprintIds.includes(body.blueprintId)
        ? [...currentSettings.enabledBlueprintIds, body.blueprintId]
        : [body.blueprintId];
    currentSettings = {
      ...currentSettings,
      vertical: body.blueprintId,
      activeBlueprintId: body.blueprintId,
      enabledBlueprintIds: nextEnabled,
      activePacks: nextEnabled,
    };
    await route.fulfill({
      json: {
        success: true,
        data: {
          activeBlueprintId: currentSettings.activeBlueprintId,
          enabledBlueprintIds: currentSettings.enabledBlueprintIds,
          activePacks: currentSettings.activePacks,
        },
      },
    });
  });

  // Minimal Contact OS dashboard stubs so /contact renders cleanly without live network calls
  await page.route('**/api/v1/crm/**', (route) => {
    if (route.request().url().includes('/crm/builder/objects')) {
      return route.fallback();
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
}

test.describe('blueprint/vertical pack isolation', () => {
  test('salon active pack hides auto-repair nav & objects while keeping salon and custom objects', async ({ page }) => {
    await injectOwnerAuth(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });
    await mockWorkspaceApis(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });

    await page.goto('/contact/settings');
    await expect(page.getByRole('link', { name: 'Salon Suite' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bridal & Events' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Warranty Claims' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Repair Bays' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Service Dispatch' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Repair Orders' })).toHaveCount(0);
  });

  test('auto_repair active pack hides salon nav, salon custom objects, and salon setup card', async ({ page }) => {
    await injectOwnerAuth(page, {
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
    });
    await mockWorkspaceApis(page, {
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
    });

    await page.goto('/contact/settings');
    await expect(page.getByRole('link', { name: 'Repair Bays' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Warranty Claims' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Salon Suite' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Bridal & Events|Stylists & Chairs/ })).toHaveCount(0);
    await expect(page.getByText('Salon & Beauty Setup')).toHaveCount(0);
  });

  test('inactive vertical URLs render the BlueprintRouteGuard notice instead of mounting the inactive OS', async ({ page }) => {
    await injectOwnerAuth(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });
    await mockWorkspaceApis(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });

    await page.goto('/auto-repair');
    await expect(page.getByRole('heading', { name: 'This pack is not active' })).toBeVisible();
    await expect(page.getByText(/auto repair pack is not active/i)).toBeVisible();

    await page.goto('/coordinator/dispatch');
    await expect(page.getByRole('heading', { name: 'This pack is not active' })).toBeVisible();
  });

  test('switching and adding packs updates nav and persists via PATCH /businesses/:id/blueprint', async ({ page }) => {
    const patchCalls: Array<{ blueprintId: string; mode?: string }> = [];
    await injectOwnerAuth(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });
    await mockWorkspaceApis(page, {
      vertical: 'salon',
      activeBlueprintId: 'salon',
      enabledBlueprintIds: ['salon'],
    });
    page.on('request', (req) => {
      if (req.method() === 'PATCH' && req.url().includes('/api/v1/businesses/biz_1/blueprint')) {
        patchCalls.push(req.postDataJSON());
      }
    });

    await page.goto('/contact/settings');
    await expect(page.getByRole('link', { name: 'Repair Bays' })).toHaveCount(0);

    // Switch pack (replace) -> auto_repair
    await page.getByLabel('Blueprint').selectOption('auto_repair');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText('Saved')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Repair Bays' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Salon Suite' })).toHaveCount(0);
    expect(patchCalls[0]).toEqual({ blueprintId: 'auto_repair', mode: 'replace' });

    // Add another pack (keep enabled packs) -> salon
    await page.getByLabel(/Add another pack/i).check();
    await page.getByLabel('Blueprint').selectOption('salon');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('link', { name: 'Repair Bays' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Salon Suite' }).first()).toBeVisible();
    expect(patchCalls[1]).toEqual({ blueprintId: 'salon', mode: 'add' });
  });

  test('hydrates active pack across devices when local storage starts empty', async ({ page }) => {
    // No initialPack in localStorage — simulates signing in on a second phone/browser
    await injectOwnerAuth(page);
    await mockWorkspaceApis(page, {
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
    });

    await page.goto('/contact/salon');
    await expect(page.getByRole('heading', { name: 'This pack is not active' })).toBeVisible();
    await expect(page.getByText(/Salon & Beauty is not the active pack/i)).toBeVisible();
  });
});
