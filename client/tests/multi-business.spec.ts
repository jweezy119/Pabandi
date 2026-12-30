import { test, expect, type Page } from '@playwright/test';

interface MockBusiness {
  id: string;
  name: string;
  vertical: string;
  activeBlueprintId: string;
  enabledBlueprintIds: string[];
  workspacePath: string;
  role: string;
  isActive: boolean;
}

const SALON_APPOINTMENTS_OBJ = {
  id: 'obj_beauty_appts',
  businessId: 'biz_salon',
  name: 'Beauty Appointment',
  pluralName: 'Beauty Appointments',
  icon: '💇',
  color: '#C77B9B',
  blueprintId: 'salon_beauty',
  fields: [
    { id: 'f_srv', name: 'service_menu_item', label: 'Service menu item', type: 'text', position: 0 },
    { id: 'f_sty', name: 'stylist', label: 'Stylist', type: 'text', position: 1 },
    { id: 'f_gst', name: 'guest_client', label: 'Guest / client', type: 'text', position: 2 },
    { id: 'f_dt', name: 'appointment_date', label: 'Appointment date', type: 'date', position: 3 },
    { id: 'f_pr', name: 'service_price', label: 'Service price', type: 'currency', position: 4 },
    { id: 'f_notes', name: 'style_notes', label: 'Style notes', type: 'longText', position: 5 },
  ],
  _count: { records: 2 },
};

const REPAIR_ORDERS_OBJ = {
  id: 'obj_repair_orders',
  businessId: 'biz_repair',
  name: 'Repair Order',
  pluralName: 'Repair Orders',
  icon: '🔧',
  color: '#C98A5A',
  blueprintId: 'auto_repair',
  fields: [
    { id: 'r_vin', name: 'vin', label: 'VIN', type: 'text', position: 0 },
    { id: 'r_yr', name: 'year', label: 'Year', type: 'number', position: 1 },
    { id: 'r_mk', name: 'make', label: 'Make', type: 'text', position: 2 },
    { id: 'r_md', name: 'model', label: 'Model', type: 'text', position: 3 },
  ],
  _count: { records: 1 },
};

const HOME_JOBS_OBJ = {
  id: 'obj_home_jobs',
  businessId: 'biz_home',
  name: 'Home Service Job',
  pluralName: 'Home Service Jobs',
  icon: '🏠',
  color: '#7C9A8B',
  blueprintId: 'home_services',
  fields: [
    { id: 'h_addr', name: 'property_address', label: 'Property address', type: 'text', position: 0 },
    { id: 'h_sys', name: 'system_type', label: 'System type', type: 'select', options: ['HVAC', 'Plumbing', 'Roofing'], position: 1 },
    { id: 'h_crew', name: 'job_crew', label: 'Job crew', type: 'text', position: 2 },
    { id: 'h_win', name: 'arrival_window', label: 'Arrival window', type: 'text', position: 3 },
    { id: 'h_insp', name: 'inspection_status', label: 'Inspection status', type: 'select', options: ['Green', 'Yellow', 'Red'], position: 4 },
    { id: 'h_st', name: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'In progress', 'Complete'], position: 5 },
  ],
  _count: { records: 1 },
};

async function injectOwnerSession(page: Page) {
  await page.addInitScript(() => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ id: 'owner_1', sub: 'owner_1', exp }))}.sig`;
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'owner_1',
            email: 'owner@pabandi.test',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            firstName: 'Multi',
            lastName: 'Owner',
          },
          token,
          refreshToken: 'refresh-owner-1',
          isAuthenticated: true,
          wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
        },
        version: 0,
      }),
    );
  });
}

async function setupMultiBusinessFixture(
  page: Page,
  initialBusinesses: MockBusiness[],
) {
  let businesses = initialBusinesses.map((b) => ({ ...b }));
  let activeBusinessId = businesses.find((b) => b.isActive)?.id ?? businesses[0]?.id ?? null;
  const authHeadersSeen: string[] = [];

  const salonRecords: any[] = [
    {
      id: 'rec_1',
      data: {
        service_menu_item: 'Bridal Hair & Dupatta Setting',
        stylist: 'Sana',
        guest_client: 'Ayesha Khan',
        appointment_date: '2026-12-30',
        service_price: 25000,
      },
    },
    {
      // Legacy CUID-keyed record verifying backward-compatible field mapping
      id: 'rec_2',
      data: {
        f_srv: 'Signature HydraFacial',
        f_sty: 'Hira',
        f_gst: 'Zara Malik',
      },
    },
  ];

  const workspacePathOf = (vertical: string) => {
    if (vertical.includes('salon') || vertical.includes('beauty')) return '/contact/salon';
    if (vertical.includes('repair')) return '/auto-repair';
    if (vertical.includes('home')) return '/contact/home-services';
    return '/contact';
  };

  await page.route(/\/api\/v1\/businesses(\/|$|\?)/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();

    if (method === 'GET' && /\/api\/v1\/businesses(\/mine)?$/.test(url.pathname)) {
      return route.fulfill({
        json: {
          success: true,
          data: businesses.map((b) => ({ ...b, isActive: b.id === activeBusinessId })),
          activeBusinessId,
          orphanObjects: [],
        },
      });
    }

    if (method === 'POST' && url.pathname.endsWith('/api/v1/businesses')) {
      const body = req.postDataJSON() as { name: string; vertical: string; activeBlueprintId?: string };
      const vKey = body.vertical || 'general_crm';
      const vertical =
        vKey === 'salon_beauty' ? 'salon' : vKey === 'general_crm' ? 'general' : vKey;
      const bp = body.activeBlueprintId || vKey;
      const enabled = vKey === 'general_crm' ? [] : [bp];
      const workspacePath = workspacePathOf(vKey);
      const created: MockBusiness = {
        id: `biz_${businesses.length + 1}_${vKey}`,
        name: body.name,
        vertical,
        activeBlueprintId: bp,
        enabledBlueprintIds: enabled,
        workspacePath,
        role: 'OWNER',
        isActive: true,
      };
      activeBusinessId = created.id;
      businesses = [
        created,
        ...businesses.map((b) => ({ ...b, isActive: false })),
      ];
      return route.fulfill({
        status: 201,
        json: {
          success: true,
          data: {
            business: created,
            settings: {
              businessId: created.id,
              vertical: created.vertical,
              activeBlueprintId: created.activeBlueprintId,
              enabledBlueprintIds: created.enabledBlueprintIds,
            },
            activeBusinessId: created.id,
            workspacePath,
          },
        },
      });
    }

    const activeMatch = url.pathname.match(/\/api\/v1\/businesses\/([^/]+)\/active$/);
    if (method === 'PATCH' && activeMatch) {
      const id = decodeURIComponent(activeMatch[1]);
      const target = businesses.find((b) => b.id === id);
      if (!target) return route.fulfill({ status: 404, json: { success: false } });
      activeBusinessId = target.id;
      businesses = businesses.map((b) => ({ ...b, isActive: b.id === id }));
      return route.fulfill({
        json: {
          success: true,
          data: { ...target, isActive: true },
        },
      });
    }

    return route.fulfill({ json: { success: true, data: { business: businesses[0] ?? null } } });
  });

  await page.route('**/api/v1/settings/config', (route) => {
    const active = businesses.find((b) => b.id === activeBusinessId);
    return route.fulfill({
      json: active
        ? {
            businessId: active.id,
            vertical: active.vertical,
            activeBlueprintId: active.activeBlueprintId,
            enabledBlueprintIds: active.enabledBlueprintIds,
          }
        : {},
    });
  });

  await page.route('**/api/v1/salon/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/objects')) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            objects: [
              { id: 's1', pluralName: 'Guests', name: 'Guest', fields: [] },
              { id: 's2', pluralName: 'Service Menu', name: 'Service Menu', fields: [] },
              { id: 's3', pluralName: 'Appointments', name: 'Appointment', fields: [] },
              { id: 's4', pluralName: 'Stylists & Chairs', name: 'Stylist / Chair', fields: [] },
              { id: 's5', pluralName: 'Bridal & Events', name: 'Bridal / Event', fields: [] },
              { id: 's6', pluralName: 'Waitlist', name: 'Waitlist', fields: [] },
              { id: 's7', pluralName: 'Reminders', name: 'Reminder', fields: [] },
            ],
          },
        },
      });
    }
    if (path.includes('/calendar')) {
      return route.fulfill({
        json: { success: true, data: { date: '2026-12-30', appointments: [], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } },
      });
    }
    if (path.endsWith('/profile')) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            profile: {
              plan: 'FREE_TRIAL',
              freePilotLimit: 3,
              pilotBookingsUsed: 0,
              merchantDeposit: {},
              pabandiCollection: {},
            },
          },
        },
      });
    }
    return route.fulfill({ json: { success: true, data: { deals: [], entries: [], counts: {} } } });
  });

  await page.route('**/api/v1/auto-repair/**', (route) =>
    route.fulfill({ json: { success: true, data: { orders: [], repairOrders: [], stats: {} } } }),
  );

  await page.route('**/api/v1/crm/builder/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    const active = businesses.find((b) => b.id === activeBusinessId);

    if (method === 'GET' && path.endsWith('/objects')) {
      const list =
        active?.vertical === 'salon'
          ? [SALON_APPOINTMENTS_OBJ]
          : active?.vertical === 'auto_repair'
          ? [REPAIR_ORDERS_OBJ]
          : active?.vertical === 'home_services'
          ? [HOME_JOBS_OBJ]
          : [SALON_APPOINTMENTS_OBJ];
      return route.fulfill({ json: { success: true, data: list } });
    }
    if (method === 'GET' && path.endsWith('/progress')) {
      return route.fulfill({ json: { success: true, data: { xp: 120, badges: ['first_object'] } } });
    }
    if (method === 'GET' && path.endsWith('/templates')) {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    if (method === 'GET' && /\/objects\/[^/]+\/records$/.test(path)) {
      if (path.includes('obj_home_jobs')) {
        return route.fulfill({
          json: {
            success: true,
            data: [
              {
                id: 'home_rec_1',
                data: {
                  property_address: '742 Evergreen Terrace',
                  system_type: 'HVAC',
                  job_crew: 'Team Alpha',
                  arrival_window: '9:00 AM - 11:00 AM',
                  inspection_status: 'Green',
                  status: 'Scheduled',
                },
              },
            ],
          },
        });
      }
      return route.fulfill({ json: { success: true, data: salonRecords } });
    }
    if (method === 'POST' && /\/objects\/[^/]+\/records$/.test(path)) {
      const body = req.postDataJSON() as { data: Record<string, unknown> };
      const created = { id: `rec_${salonRecords.length + 1}`, data: body.data };
      salonRecords.unshift(created);
      return route.fulfill({ status: 201, json: { success: true, data: created } });
    }
    return route.fulfill({ json: { success: true, data: {} } });
  });

  await page.route('**/api/v1/crm/**', (route) => {
    const req = route.request();
    if (req.url().includes('/crm/builder/')) return route.fallback();
    authHeadersSeen.push(req.headers()['authorization'] || '');
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await page.route('**/api/v1/business/stats*', (route) =>
    route.fulfill({ json: { success: true, data: { clients: 0, deals: 0, jobs: 0, revenue: 0 } } }),
  );

  return { authHeadersSeen };
}

const TWO_BUSINESSES: MockBusiness[] = [
  {
    id: 'biz_salon',
    name: 'Noor Salon Studio',
    vertical: 'salon',
    activeBlueprintId: 'salon_beauty',
    enabledBlueprintIds: ['salon_beauty'],
    workspacePath: '/contact/salon',
    role: 'OWNER',
    isActive: true,
  },
  {
    id: 'biz_repair',
    name: 'Apex Auto Care',
    vertical: 'auto_repair',
    activeBlueprintId: 'auto_repair',
    enabledBlueprintIds: ['auto_repair'],
    workspacePath: '/auto-repair',
    role: 'OWNER',
    isActive: false,
  },
];

test.describe('Multi-business workspaces, strict 4-vertical isolation & builder modal', () => {
  test('fresh account shows zero dummy businesses, single + New Business CTA, and routes directly to chosen vertical workspace', async ({ page }) => {
    await injectOwnerSession(page);
    await setupMultiBusinessFixture(page, []);

    await page.goto('/contact/settings');
    await page.getByTestId('business-switcher-trigger').click();
    const menu = page.getByRole('menu');
    await expect(menu).toContainText('No business workspaces yet');
    await expect(menu).not.toContainText(/Autoshops|Aurora Salon|Beauty Studio by Ambreen|My Business/i);
    // Only ONE "+ New Business / Project" menu item inside the dropdown
    await expect(menu.getByRole('menuitem', { name: '+ New Business / Project' })).toHaveCount(1);

    await menu.getByRole('menuitem', { name: '+ New Business / Project' }).click();
    const modal = page.getByRole('dialog', { name: 'Create business workspace' });
    await expect(modal).toBeVisible();
    // All 4 required reusable business types are offered
    await expect(modal.getByTestId('workspace-type-salon_beauty')).toBeVisible();
    await expect(modal.getByTestId('workspace-type-auto_repair')).toBeVisible();
    await expect(modal.getByTestId('workspace-type-home_services')).toBeVisible();
    await expect(modal.getByTestId('workspace-type-general_crm')).toBeVisible();

    // Create Salon & Beauty business -> immediately routes to /contact/salon
    await modal.getByLabel(/Business name/i).fill('Silk & Glow Salon');
    await modal.getByTestId('workspace-type-salon_beauty').click();
    if (process.env.CAPTURE_REVIEW_SCREENSHOTS === '1' && process.env.REVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.REVIEW_SCREENSHOT_DIR}/1-create-workspace-modal-4-types.png` });
    }
    await modal.getByRole('button', { name: /Create & open Salon & Beauty/i }).click();

    await expect(page).toHaveURL(/\/contact\/salon/);
    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
    if (process.env.CAPTURE_REVIEW_SCREENSHOTS === '1' && process.env.REVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.REVIEW_SCREENSHOT_DIR}/2-salon-desk-specialized-workspace.png` });
    }

    // Zero wallet/Solana/escrow/PAB wording on Salon workspace
    const salonText = (await page.locator('body').innerText()).toLowerCase();
    expect(salonText).not.toMatch(/escrow|solana|\bwallet\b|\bpab\b/);

    // Now create a Home Services business from the Salon header switcher -> routes to /contact/home-services
    await page.getByTestId('business-switcher-trigger').click();
    await page.getByRole('menuitem', { name: '+ New Business / Project' }).click();
    const homeModal = page.getByRole('dialog', { name: 'Create business workspace' });
    await homeModal.getByLabel(/Business name/i).fill('Metro HVAC & Plumbing');
    await homeModal.getByTestId('workspace-type-home_services').click();
    await homeModal.getByRole('button', { name: /Create & open Home Services/i }).click();

    await expect(page).toHaveURL(/\/contact\/home-services/);
    await expect(page.getByText('742 Evergreen Terrace')).toBeVisible();
    await expect(page.getByText('Green Inspection')).toBeVisible();
  });

  test('switcher lists owned Salon & Auto Repair businesses, isolates nav strictly, guards inactive URLs, and persists across reload', async ({ page }) => {
    await injectOwnerSession(page);
    const { authHeadersSeen } = await setupMultiBusinessFixture(page, TWO_BUSINESSES);

    // Start on /settings -> resolves cleanly to /contact/settings (no 404!)
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/contact\/settings/);
    await expect(page.getByRole('heading', { name: /Settings & Workspaces/i })).toBeVisible();

    // Active business is Noor Salon Studio -> Salon nav items shown, Auto Repair items strictly hidden
    const sidebar = page.getByRole('navigation', { name: /Contact OS navigation/i });
    await expect(sidebar.getByRole('link', { name: 'Today / Chair Board' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Bridal & Events' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Stylists & Chairs' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Waitlist' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Repair Bays' })).toHaveCount(0);
    await expect(sidebar.getByRole('link', { name: 'Service Dispatch' })).toHaveCount(0);
    await expect(sidebar.getByRole('link', { name: 'Coordinator' })).toHaveCount(0);
    await expect(sidebar.getByRole('link', { name: 'Companies' })).toHaveCount(0);

    // Direct URL to /auto-repair while Salon is active is blocked by BlueprintRouteGuard
    await page.goto('/auto-repair');
    await expect(page.getByRole('heading', { name: 'This pack is not active' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to active workspace' }).click();
    await expect(page).toHaveURL(/\/contact\/salon/);

    // Switch to Apex Auto Care via BusinessSwitcher -> routes to /auto-repair & persists across reload
    await page.getByTestId('business-switcher-trigger').click();
    await page.getByRole('menuitem', { name: /Apex Auto Care/i }).click();
    await expect(page).toHaveURL(/\/auto-repair/);

    await page.goto('/contact/settings');
    await page.reload();
    await expect(page.getByTestId('business-switcher-trigger')).toContainText('Apex Auto Care');
    const repairSidebar = page.getByRole('navigation', { name: /Contact OS navigation/i });
    await expect(repairSidebar.getByRole('link', { name: 'Repair Bays' })).toBeVisible();
    await expect(repairSidebar.getByRole('link', { name: 'Vehicles (VIN)' })).toBeVisible();
    await expect(repairSidebar.getByRole('link', { name: 'Service Dispatch' })).toBeVisible();
    await expect(repairSidebar.getByRole('link', { name: 'DVI & Photos' })).toBeVisible();
    await expect(repairSidebar.getByRole('link', { name: /Today \/ Chair Board|Bridal & Events|Waitlist|Stylists & Chairs/i })).toHaveCount(0);
    if (process.env.CAPTURE_REVIEW_SCREENSHOTS === '1' && process.env.REVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.REVIEW_SCREENSHOT_DIR}/3-auto-repair-isolated-nav-and-settings.png` });
    }

    // Direct URL to /contact/salon while Auto Repair is active is blocked by BlueprintRouteGuard
    await page.goto('/contact/salon');
    await expect(page.getByRole('heading', { name: 'This pack is not active' })).toBeVisible();

    // Verify CommandCenter queries carry Authorization Bearer header (no unauthenticated 401 storm)
    await page.goto('/contact');
    await expect.poll(() => authHeadersSeen.length).toBeGreaterThan(0);
    for (const hdr of authHeadersSeen) {
      expect(hdr).toMatch(/^Bearer eyJ/);
    }
  });

  test('builder object view displays real Beauty Appointment values, opens CrmRecordFormModal, saves, and has no 375px overflow', async ({ page }) => {
    await injectOwnerSession(page);
    await setupMultiBusinessFixture(page, TWO_BUSINESSES);

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Beauty Appointments/i }).first().click();

    // Both canonical and legacy ID-keyed records display real values (not "Service menu item: —")
    await expect(page.getByText('Bridal Hair & Dupatta Setting')).toBeVisible();
    await expect(page.getByText('Ayesha Khan')).toBeVisible();
    await expect(page.getByText('Signature HydraFacial')).toBeVisible();
    await expect(page.getByText('Zara Malik')).toBeVisible();
    expect((await page.locator('body').innerText()).toLowerCase()).not.toMatch(/service menu item:\s*—/);
    expect(await page.locator('input[type="text"]').count()).toBeLessThan(8);

    // Create a new Beauty Appointment through CrmRecordFormModal
    await page.getByRole('button', { name: '+ New Entry' }).click();
    const modal = page.getByRole('dialog', { name: /New Beauty Appointment/i });
    await expect(modal).toBeVisible();
    await modal.getByLabel(/Service menu item/i).fill('Mehndi Party Styling');
    await modal.getByLabel(/Stylist/i).fill('Nadia');
    await modal.getByLabel(/Guest \/ client/i).fill('Maryam Tariq');
    if (process.env.CAPTURE_REVIEW_SCREENSHOTS === '1' && process.env.REVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.REVIEW_SCREENSHOT_DIR}/4-builder-record-form-modal.png` });
    }
    await modal.getByRole('button', { name: '+ Add entry' }).click();

    await expect(modal).toHaveCount(0);
    await expect(page.getByText('Mehndi Party Styling')).toBeVisible();
    await expect(page.getByText('Maryam Tariq')).toBeVisible();
    if (process.env.CAPTURE_REVIEW_SCREENSHOTS === '1' && process.env.REVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.REVIEW_SCREENSHOT_DIR}/5-builder-object-table-real-values.png` });
    }

    // 375px mobile viewport no-overflow check
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
