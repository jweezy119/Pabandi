import { test, expect, type Page } from '@playwright/test';

/**
 * Escrow/UI guardrail: the daily CRM and the customer tracker must not expose
 * wallet, escrow, Solana or PAB wording. These are the surfaces where a
 * customer or shop operator should see plain service/status language.
 */

const FORBIDDEN = /escrow|solana|\bwallet\b|\bPAB\b/i;

function json(route: any, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type,authorization',
    },
    body: JSON.stringify(body),
  });
}

async function expectNoCryptoWording(page: Page) {
  await expect(page.locator('body')).not.toContainText(FORBIDDEN);
}

async function injectBusinessAuth(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_1',
            email: 'qa-escrow@example.com',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_1',
            firstName: 'QA',
            lastName: 'Escrow',
          },
          token: 'test-token',
          refreshToken: 'test-refresh',
          isAuthenticated: true,
          wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
        },
        version: 0,
      }),
    );
  });
}

const MAGIC = {
  type: 'repair_order',
  id: 'repair_1',
  title: 'Front Brake Service',
  description: 'Inspect the front brakes, replace pads and rotors, and verify the braking system.',
  amount: 320,
  totalAmount: 320,
  depositAmount: 80,
  amountPaid: 80,
  remainingBalanceUsd: 240,
  finalPaid: false,
  pickedUpAt: null,
  odometerIn: 64250,
  obdCodes: ['P0420'],
  obdExplanation: 'Catalyst efficiency is below the expected range.',
  taxRatePct: 8.25,
  shopSuppliesFee: 18,
  returnOldParts: true,
  currency: 'USD',
  usdAmount: 320,
  pkrAmount: 89440,
  rate: 279.5,
  status: 'IN_PROGRESS',
  isPaid: false,
  isBookedByAgent: false,
  fairPriceVerified: true,
  fairPriceReport: { passed: true, badge: 'Fair-Price Verified', summary: 'Within 20% of the regional average.' },
  itemizedEstimate: {
    items: [{ description: 'Front brake pads & rotors', partCost: 120, laborHours: 1.5, laborRate: 130, total: 315 }],
    partsSubtotal: 120,
    laborSubtotal: 195,
    shopSuppliesFee: 18,
    taxAmount: 25,
    grandTotal: 358,
    depositAmount: 80,
  },
  dviPhotos: [
    { kind: 'before', url: 'https://example.com/before.jpg', label: 'Before' },
    { kind: 'after', url: 'https://example.com/after.jpg', label: 'After' },
  ],
  visionProofHash: 'proof_123',
  vehicle: { id: 'vehicle_1', vin: '1HGCV1F30MA000001', year: 2021, make: 'Honda', model: 'Accord', licensePlate: 'IL-8842X' },
  business: { id: 'biz_1', name: 'Precision Auto Care', trustScore: 92, fairPriceScore: 90, communicationScore: 95, isVerified: true, verificationStatus: 'VERIFIED' },
  client: { id: 'client_1', name: 'Marcus Bell', email: 'marcus@example.com', phone: '+131****0199' },
  whatsappShareText: 'Track your repair',
  whatsappShareUrl: 'https://wa.me/13125550199',
};

test.describe('Escrow/UI invisible guardrail', () => {
  test('customer Magic Link tracker has six steps and no wallet/escrow/Solana/PAB wording', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('**/api/v1/public/magic/repair_1', (route) =>
      json(route, { success: true, data: MAGIC }),
    );
    await page.goto('/b/repair_1');
    await expect(page.getByRole('heading', { name: 'Precision Auto Care' })).toBeVisible();
    for (const label of ['Checked In', 'Inspecting', 'Needs Approval', 'In Progress', 'Ready', 'Completed']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('Protected Deposit').first()).toBeVisible();
    await expectNoCryptoWording(page);
    expect(pageErrors).toEqual([]);
  });

  const ORDERS = [
    {
      id: 'ro_inspecting',
      vehicle: { year: 2021, make: 'Honda', model: 'Accord', vin: '1HGCV1F30MA000001', licensePlate: 'IL-8842X' },
      serviceType: 'Brake Service',
      clientName: 'Marcus Bell',
      clientPhone: '+131****0199',
      totalAmount: 320,
      depositAmount: 80,
      depositPaid: false,
      status: 'INSPECTING',
      bay: 'Bay 2',
      tech: 'Alex',
      dviPhotos: [],
      itemizedEstimate: {
        items: [{ description: 'Front brake pads & rotors', partCost: 120, laborHours: 1.5, laborRate: 130, total: 315 }],
        shopSuppliesFee: 18,
        taxAmount: 25,
      },
      fairPriceVerified: true,
      isBookedByAgent: false,
      visionProofHash: 'proof_123',
    },
    {
      id: 'ro_ready',
      vehicle: { year: 2019, make: 'Toyota', model: 'Camry', vin: '4T1B11HK5KU123456', licensePlate: 'IL-7712B' },
      serviceType: 'Oil Change',
      clientName: 'Priya Shah',
      clientPhone: '+131****0188',
      totalAmount: 140,
      depositAmount: 35,
      depositPaid: true,
      status: 'READY',
      bay: 'Bay 1',
      tech: 'Sam',
      dviPhotos: [],
      itemizedEstimate: {
        items: [{ description: 'Oil & filter', partCost: 45, laborHours: 0.5, laborRate: 130, total: 110 }],
        shopSuppliesFee: 10,
        taxAmount: 12,
      },
      fairPriceVerified: true,
      isBookedByAgent: false,
      visionProofHash: null,
    },
    {
      id: 'ro_review',
      vehicle: { year: 2020, make: 'Ford', model: 'Escape', vin: '1FMCU9JHXXUA12345', licensePlate: 'IL-9930C' },
      serviceType: 'Diagnostic',
      clientName: 'Dana Lee',
      clientPhone: '+131****0177',
      totalAmount: 260,
      depositAmount: 65,
      depositPaid: false,
      status: 'PENDING_MANUAL_REVIEW',
      bay: 'Bay 3',
      tech: 'Chris',
      dviPhotos: [],
      itemizedEstimate: { items: [], shopSuppliesFee: 0, taxAmount: 0 },
      fairPriceVerified: false,
      isBookedByAgent: true,
      visionProofHash: null,
    },
  ];

  test('Bay Board and reputation strip show plain repair language only', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await injectBusinessAuth(page);
    await page.route('**/api/v1/auto-repair/orders', (route) => json(route, { success: true, data: ORDERS }));
    await page.goto('/auto-repair');

    await expect(page.getByRole('heading', { name: 'Auto Repair Bay Command' })).toBeVisible();
    for (const column of ['Checked In', 'Inspecting', 'Needs Approval', 'Manual Review', 'In Progress', 'Ready', 'Picked Up']) {
      await expect(page.getByText(column, { exact: true }).first()).toBeVisible();
    }
    // The reputation strip on the same dashboard: no token/wallet/escrow labels.
    for (const label of ['Photo-Verified', 'Fair-Price Verified', 'DVI Completion', 'No Manual-Review Holds']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expectNoCryptoWording(page);
    expect(pageErrors.filter((message) => !/localStorage|Privy/i.test(message))).toEqual([]);
  });

  const FIELDS = Array.from({ length: 27 }, (_, index) => ({
    id: `field_${index}`,
    name: `field_${index}`,
    label: index === 0 ? 'VIN' : index === 1 ? 'Year' : index === 2 ? 'Make' : index === 3 ? 'Model' : `Field ${index + 1}`,
    type: index === 1 ? 'number' : 'text',
    options: null,
    required: false,
    position: index,
  }));

  const makeFields = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => ({
      id: `${prefix}_${index}`,
      name: `${prefix}_${index}`,
      label: index === 0 ? 'Property address' : index === 1 ? 'System type' : `Field ${index + 1}`,
      type: 'text',
      options: null,
      required: false,
      position: index,
    }));

  const HOME_OBJECT = {
    id: 'obj_home_jobs',
    name: 'Home Service Job',
    pluralName: 'Home Service Jobs',
    icon: '🏠',
    color: '#7C9A8B',
    fields: makeFields(29, 'home'),
    _count: { records: 0 },
  };

  const SALON_OBJECT = {
    id: 'obj_beauty_appointments',
    name: 'Beauty Appointment',
    pluralName: 'Beauty Appointments',
    icon: '💇',
    color: '#C77B9B',
    fields: makeFields(23, 'salon'),
    _count: { records: 0 },
  };

  const safeDecode = (path: string) => {
    try {
      return decodeURIComponent(path);
    } catch {
      return path;
    }
  };

  async function mockBuilderApi(page: Page) {
    let home = 0;
    let salon = 0;
    await page.route('**/api/v1/crm/builder/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const decoded = safeDecode(path);
      if (request.method() === 'GET' && path.endsWith('/crm/builder/objects')) {
        return json(route, { success: true, data: [HOME_OBJECT, SALON_OBJECT] });
      }
      if (request.method() === 'GET' && path.endsWith('/crm/builder/progress')) {
        return json(route, { success: true, data: { xp: 0, badges: [] } });
      }
      if (request.method() === 'GET' && path.endsWith('/crm/builder/templates')) {
        return json(route, { success: true, data: [] });
      }
      if (request.method() === 'GET' && /\/crm\/builder\/objects\/[^/]+\/records$/.test(path)) {
        return json(route, { success: true, data: [] });
      }
      if (request.method() === 'POST' && decoded.endsWith('/crm/builder/templates/builtin:home-services/use')) {
        home += 1;
        return json(route, {
          success: true,
          idempotent: home > 1,
          data: home === 1 ? HOME_OBJECT : { ...HOME_OBJECT, fields: HOME_OBJECT.fields },
        }, home === 1 ? 201 : 200);
      }
      if (request.method() === 'POST' && decoded.endsWith('/crm/builder/templates/builtin:salon/use')) {
        salon += 1;
        return json(route, {
          success: true,
          idempotent: salon > 1,
          data: salon === 1 ? SALON_OBJECT : { ...SALON_OBJECT, fields: SALON_OBJECT.fields },
        }, salon === 1 ? 201 : 200);
      }
      return route.fulfill({ status: 404, json: { success: false, error: 'Not mocked' } });
    });
  }

  test('Home Services and Salon & Beauty blueprint apply stays free of wallet/escrow/Solana/PAB wording', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await mockBuilderApi(page);
    await injectBusinessAuth(page);

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Home Services blueprint/i }).click();
    await expect(page.getByText(/29 details/)).toBeVisible();
    await expectNoCryptoWording(page);

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Salon & Beauty blueprint/i }).click();
    await expect(page.getByText(/23 details/)).toBeVisible();
    await expectNoCryptoWording(page);

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Home Services blueprint/i }).click();
    await expect(page.getByText(/29 details/)).toBeVisible();
    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Salon & Beauty blueprint/i }).click();
    await expect(page.getByText(/23 details/)).toBeVisible();
    await expectNoCryptoWording(page);
    expect(pageErrors.filter((message) => /reading 'map'|Cannot read properties of undefined/.test(message))).toEqual([]);
  });

  const SETTINGS = {
    vertical: 'auto_repair',
    enabledModules: ['contact'],
    enabledFeatures: { contact: ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'] },
    customFields: {},
    pipelineStages: [],
    dashboardLayout: [],
    hideAdvancedByDefault: true,
    hasCompletedSetup: true,
    logoUrl: 'https://cdn.pabandi.test/logo.png',
    name: 'Test Auto Repair',
    website: 'https://testrepair.example',
    domain: 'testrepair.example',
    paymentConnected: true,
    smsConnected: true,
    whatsappConnected: true,
  };

  test('daily ContactOS dashboard has no wallet/escrow/Solana/PAB wording', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.addInitScript((settings) => {
      const payload = btoa(JSON.stringify({ sub: 'user_1', exp: Math.floor(Date.now() / 1000) + 3600 }));
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({
          state: {
            user: {
              id: 'user_1',
              email: 'judge_owner@pabandi.app',
              firstName: 'Test',
              lastName: 'Owner',
              role: 'BUSINESS',
              preferredMode: 'business',
              businessId: 'biz_1',
              business: { id: 'biz_1', name: 'Test Auto Repair' },
              profileType: 'SERVICE_BUSINESS',
            },
            token: 'header.payload.signature',
            refreshToken: 'refresh_1',
            isAuthenticated: true,
            wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
          },
          version: 0,
        }),
      );
      localStorage.setItem('business-settings-storage', JSON.stringify({ state: { settings }, version: 0 }));
      localStorage.setItem('businessId', 'biz_1');
    }, SETTINGS);

    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      if (!['https://api.pabandi.com', 'http://127.0.0.1:4174', 'http://127.0.0.1:5174', 'http://localhost:5000', 'http://localhost:4000'].includes(url.origin)) {
        return route.fallback();
      }
      const path = url.pathname;
      if (path.endsWith('/auth/me')) return json(route, { data: { id: 'user_1', email: 'judge_owner@pabandi.app', firstName: 'Test', lastName: 'Owner', role: 'BUSINESS', preferredMode: 'business', businessId: 'biz_1', business: { id: 'biz_1', name: 'Test Auto Repair' }, profileType: 'SERVICE_BUSINESS' } });
      if (path.endsWith('/business/stats')) return json(route, { data: { businessId: 'biz_1', businessName: 'Test Auto Repair', todayRevenue: 1250, todayJobs: [] } });
      if (path.endsWith('/settings/business')) return json(route, { data: SETTINGS });
      if (/\/crm\/(tasks|deals|activities|jobs)$/.test(path)) return json(route, { data: [] });
      return json(route, { data: [] });
    });

    await page.goto('/contact');
    await expect(page.getByText(/Your bays, VIN-decoded repair orders/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Today's Jobs/i)).toBeVisible();
    await expectNoCryptoWording(page);
    // Privy/analytics may run in a third-party frame where localStorage is
    // unavailable; that is not app wording or an app page error.
    const benignErrors = pageErrors.filter((message) => !/localStorage.*Access is denied|analytics_events|auth\.privy\.io/i.test(message));
    expect(benignErrors).toEqual([]);
  });
});