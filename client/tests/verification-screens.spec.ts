import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { auditPage } from './contrast-audit';

const USER = {
  id: 'user_1',
  email: 'judge_owner@pabandi.app',
  firstName: 'Test',
  lastName: 'Owner',
  role: 'BUSINESS',
  preferredMode: 'business',
  businessId: 'biz_1',
  business: { id: 'biz_1', name: 'Test Auto Repair' },
  profileType: 'SERVICE_BUSINESS',
};

const SETTINGS = {
  vertical: 'auto_repair',
  enabledModules: ['contact'],
  enabledFeatures: {
    contact: ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'],
  },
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

function json(route: any, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    // The app calls api.pabandi.com cross-origin; fulfilled responses need the
    // same CORS headers the real backend sends.
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type,authorization',
    },
    body: JSON.stringify(body),
  });
}

// Privy's app config is fetched from https://auth.privy.io/api/v1/apps/<id>.
// A broad '/api/v1/' matcher would intercept it and hand Privy the CRM mock's
// {"data":[]}, which its provider treats as the app config. Mock only the
// app's own API origins and let Privy (and everything else) pass through.
const APP_API_ORIGINS = new Set(['https://api.pabandi.com', 'http://127.0.0.1:4174', 'http://localhost:4000']);

async function seedStorage(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript(
    ({ theme, user, settings }) => {
      const payload = btoa(
        JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }),
      );
      const token = `header.${payload}.signature`;
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({
          state: {
            user,
            token,
            refreshToken: 'refresh_1',
            isAuthenticated: true,
            wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
          },
          version: 0,
        }),
      );
      localStorage.setItem('business-settings-storage', JSON.stringify({ state: { settings }, version: 0 }));
      localStorage.setItem('businessId', user.businessId);
      localStorage.setItem('pabandi-theme', theme);
      if (theme === 'dark' && document.documentElement) document.documentElement.dataset.theme = 'dark';
      else if (document.documentElement) delete document.documentElement.dataset.theme;
    },
    { theme, user: USER, settings: SETTINGS },
  );
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `horizontal overflow of ${overflow}px`).toBeLessThanOrEqual(1);
}

async function exerciseMobileDrawer(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 800) {
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('navigation', { name: /Contact OS navigation/i })).toBeVisible();
    await page.getByRole('button', { name: 'Close sidebar' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
}

async function mockBuilderApi(page: Page) {
  let objects: any[] = [];
  const repairObject = {
    id: 'obj_repair',
    name: 'Repair Order',
    pluralName: 'Repair Orders',
    icon: '🔧',
    color: '#C98A5A',
    fields: [
      { id: 'f_vin', name: 'vin', label: 'VIN', type: 'text' },
      { id: 'f_year', name: 'year', label: 'Year', type: 'number' },
      { id: 'f_make', name: 'make', label: 'Make', type: 'text' },
      { id: 'f_model', name: 'model', label: 'Model', type: 'text' },
      { id: 'f_trim', name: 'trim', label: 'Trim', type: 'text' },
      { id: 'f_status', name: 'repair_status', label: 'Repair status', type: 'select', options: ['Checked in', 'In progress', 'Ready'] },
    ],
  };

  await page.route('**/api/v1/**', async (route) => {
    const requestUrl = new URL(route.request().url());
    // Never answer Privy's own config/API calls with CRM fixtures. Only the
    // app's API origins are mocked; everything else (auth.privy.io) goes to
    // the network via route.fallback().
    if (!APP_API_ORIGINS.has(requestUrl.origin) || !requestUrl.pathname.startsWith('/api/v1/')) {
      return route.fallback();
    }
    const path = requestUrl.pathname;
    const method = route.request().method();

    if (path.endsWith('/crm/builder/progress')) {
      return json(route, { data: { xp: 0, badges: [] } });
    }
    if (path.endsWith('/crm/builder/templates')) {
      return json(route, { data: [] });
    }
    if (path.endsWith('/crm/builder/templates/builtin:auto-repair/use') && method === 'POST') {
      objects = [repairObject];
      return json(route, { success: true, data: repairObject }, 201);
    }
    if (path.endsWith('/crm/builder/objects') && method === 'GET') {
      return json(route, { data: objects });
    }
    if (path.includes('/vehicles/decode-vin/')) {
      return json(route, { data: { year: 2021, make: 'Toyota', model: 'Camry', trim: 'LE' } });
    }
    return json(route, { data: [] });
  });
}

async function mockContactOSApi(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const requestUrl = new URL(route.request().url());
    // Never answer Privy's own config/API calls with CRM fixtures. Only the
    // app's API origins are mocked; everything else (auth.privy.io) goes to
    // the network via route.fallback().
    if (!APP_API_ORIGINS.has(requestUrl.origin) || !requestUrl.pathname.startsWith('/api/v1/')) {
      return route.fallback();
    }
    const path = requestUrl.pathname;
    if (path.endsWith('/auth/me')) {
      return json(route, { data: USER });
    }
    if (path.endsWith('/business/stats')) {
      return json(route, {
        data: {
          businessId: 'biz_1',
          businessName: 'Test Auto Repair',
          todayRevenue: 1250,
          todayJobs: [{ id: 'job_1', status: 'attended', customerName: 'A. Customer' }],
        },
      });
    }
    if (path.endsWith('/settings/business')) {
      return json(route, { data: SETTINGS });
    }
    return json(route, { data: [] });
  });
}

async function mockChannelsApi(page: Page) {
  const deliveries = [
    {
      id: 'deliv_1',
      createdAt: '2026-01-01T12:00:00.000Z',
      source: 'test',
      status: 'DELIVERED',
      httpStatus: 201,
      responseText: 'Test message accepted',
    },
  ];

  await page.route('**/api/v1/**', async (route) => {
    const requestUrl = new URL(route.request().url());
    // Never answer Privy's own config/API calls with CRM fixtures. Only the
    // app's API origins are mocked; everything else (auth.privy.io) goes to
    // the network via route.fallback().
    if (!APP_API_ORIGINS.has(requestUrl.origin) || !requestUrl.pathname.startsWith('/api/v1/')) {
      return route.fallback();
    }
    const path = requestUrl.pathname;
    const method = route.request().method();

    if (path.endsWith('/auth/me')) return json(route, { data: USER });
    if (path.endsWith('/settings/business')) return json(route, { data: SETTINGS });
    if (path.endsWith('/channels/mail')) {
      return json(route, { data: { email: 'owner@example.com', lastError: null } });
    }
    if (path.endsWith('/channels/calendar')) return json(route, { data: null });
    if (path.match(/\/channels\/[^/]+\/messages(\?|$)/)) return json(route, { data: [] });
    if (path.endsWith('/channels/oauth/accounts')) return json(route, { data: [] });
    if (path.endsWith('/channels/oauth/config')) return json(route, { data: { configured: false } });
    if (path.endsWith('/channels/ingest/secret')) {
      return json(route, { data: { hasSecret: true, rotatedAt: '2026-01-01T00:00:00.000Z' } });
    }
    if (path.endsWith('/channels/ingest/deliveries')) return json(route, { data: deliveries });
    if (path.endsWith('/channels/ingest/test') && method === 'POST') {
      return json(route, { success: true, data: { message: { id: 'msg_test' } } });
    }
    return json(route, { data: [] });
  });
}

async function openScreen(page: Page, path: string) {
  const errors: string[] = [];
  const privyConfig: { status: number; body: string }[] = [];
  const failedResponses: string[] = [];

  // Known third-party noise in this harness: Privy analytics is not allowed for
  // the test origin, and its embedded widget lives in a cross-origin iframe whose
  // frame-ancestors does not include 127.0.0.1. None of these are app errors.
  // The Privy fallback boundary and wallet-provider errors are NOT in this list.
  const BENIGN = [
    /analytics_events/,
    /status of 403/,
    /postMessage.*target origin/,
    /Framing 'https:\/\/auth\.privy\.io\//,
    /localStorage.*Access is denied/,
    /Access to (fetch|XMLHttpRequest) at 'https:\/\/auth\.privy\.io/i,
  ];

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error' || msg.type() === 'warning') {
      errors.push(`[console:${msg.type()}] ${text}`);
      if (!BENIGN.some((r) => r.test(text))) console.log(`[console:${msg.type()}]`, text);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`[pageerror] ${err.message}`);
    console.log('[pageerror]', err.message, '\n', err.stack);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('auth.privy.io/api/v1/apps/')) {
      res.text().then((body) => privyConfig.push({ status: res.status(), body: body.slice(0, 1000) })).catch(() => {});
    }
    // 5xx from the app API during initial load is a real failure (the VIN
    // decode 500 is injected later by the test and is not part of this check).
    if (res.status() >= 500 && !url.includes('auth.privy.io')) {
      failedResponses.push(`${res.status()} ${url}`);
    }
  });

  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  // Regression guard for the root cause: the old '**/api/v1/**' catch-all
  // matched https://auth.privy.io/api/v1/apps/<id> and answered {"data":[]}.
  // Privy must receive the real app config, not an empty CRM-shaped object.
  expect(privyConfig.length, 'Privy app config request should be observed').toBeGreaterThan(0);
  for (const cfg of privyConfig) {
    expect(cfg.status, `Privy config HTTP ${cfg.status}: ${cfg.body.slice(0, 200)}`).toBe(200);
    expect(cfg.body).not.toMatch(/^\s*\{\s*"data"\s*:\s*\[\]\s*\}\s*$/);
    expect(cfg.body).toContain('"id":"');
  }
  expect(failedResponses, `Initial-load 5xx:\n${failedResponses.join('\n')}`).toEqual([]);

  const appErrors = errors.filter((e) => !BENIGN.some((r) => r.test(e)));
  expect(appErrors, `Uncaught app errors:\n${appErrors.join('\n')}`).toEqual([]);
}

const SCREENS = [
  {
    name: 'CrmBuilderPage',
    path: '/contact/builder',
    setup: mockBuilderApi,
    test: async (page: Page) => {
      await expect(page.getByText(/Make the CRM yours/i)).toBeVisible();
      await page.getByRole('button', { name: /Apply Auto Repair blueprint/i }).click();
      await expect(page.getByRole('heading', { name: /Your stuff/i })).toBeVisible();
      await expect(page.getByPlaceholder('17-character VIN')).toBeVisible();

      await page.getByPlaceholder('17-character VIN').fill('1HGCM82633A004352');
      await page.getByRole('button', { name: 'Decode VIN' }).click();
      await expect(page.getByText(/Decoded:/)).toBeVisible();
      await expect(page.getByLabel('Year', { exact: true })).toHaveValue('2021');
      await expect(page.getByLabel('Make', { exact: true })).toHaveValue('Toyota');
      await expect(page.getByLabel('Model', { exact: true })).toHaveValue('Camry');
      await expect(page.getByLabel('Trim', { exact: true })).toHaveValue('LE');

      // Empty manufacturer response: no partially filled fields, no fake dashes.
      await page.route('**/api/v1/vehicles/decode-vin/**', (route) =>
        json(route, { data: {} }),
      );
      await page.getByPlaceholder('17-character VIN').fill('1HGCM82633A004352');
      await page.getByRole('button', { name: 'Decode VIN' }).click();
      await expect(page.getByText(/returned no year, make, model or trim/i)).toBeVisible();

      // Failure: surface a clear fallback instead of an unhandled request error.
      await page.route('**/api/v1/vehicles/decode-vin/**', (route) =>
        json(route, { success: false, error: 'NHTSA unavailable' }, 500),
      );
      await page.getByRole('button', { name: 'Decode VIN' }).click();
      await expect(page.getByText(/VIN decode unavailable/i)).toBeVisible();
    },
  },
  {
    name: 'ContactOSPage',
    path: '/contact',
    setup: mockContactOSApi,
    test: async (page: Page) => {
      await expect(page.getByText(/Your bays, VIN-decoded repair orders/i)).toBeVisible();
      await expect(page.getByText(/Today's Jobs/i)).toBeVisible();
      await expect(page.getByRole('button', { name: /Repair Orders/i })).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/Pending Escrows/i);
      await expect(page.locator('body')).not.toContainText(/\bWallet\b/i);
      await expect(page.locator('body')).not.toContainText(/Solana/i);
    },
  },
  {
    name: 'ChannelsSettingsPage',
    path: '/contact/settings/channels',
    setup: mockChannelsApi,
    test: async (page: Page, context: BrowserContext) => {
      await expect(page.getByText(/6 of 6 connected/i)).toBeVisible();

      const example = page.locator('pre').filter({ hasText: 'x-pabandi-timestamp' });
      await expect(example).toBeVisible();
      const text = (await example.innerText()) as string;
      expect(text).toContain('timestamp.rawBody');
      expect(text).toContain('x-pabandi-timestamp');
      const continuations = text.split('\n').filter((line) => /\\$/.test(line));
      expect(continuations.length).toBeGreaterThan(0);
      expect(text).not.toMatch(/\\\\$/m);

      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.getByRole('button', { name: 'Copy example' }).click();
      await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard).toContain('x-pabandi-timestamp');
      expect(clipboard).not.toMatch(/\\\\$/m);

      await page.getByRole('button', { name: /Send test webhook/i }).click();
      await expect(page.getByText(/Test webhook accepted/i)).toBeVisible();
      await expect(page.getByText(/DELIVERED/i).first()).toBeVisible();

      // The counter is derived, not hardcoded: drop email and calendar, expect 5 of 6.
      await page.route('**/api/v1/channels/mail', (route) => json(route, { data: null }));
      await page.route('**/api/v1/channels/calendar', (route) => json(route, { data: null }));
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.getByText(/5 of 6 connected/i)).toBeVisible();
    },
  },
];

for (const theme of ['light', 'dark'] as const) {
  for (const vp of [
    { name: 'desktop', width: 1280, height: 900 },
    { name: 'mobile', width: 390, height: 844 },
  ] as const) {
    for (const screen of SCREENS) {
      test.describe(`${screen.name} — ${theme} — ${vp.name}`, () => {
        test.use({ viewport: { width: vp.width, height: vp.height } });

        test(`renders, is AA contrast, and has no horizontal overflow`, async ({ page, context }) => {
          await seedStorage(page, theme);
          await screen.setup(page);
          await openScreen(page, screen.path);
          await screen.test(page, context);
          if (screen.name === 'CrmBuilderPage') {
            // The apply flow shows a 2.2s confetti/celebration overlay; audit
            // after it leaves so the fixed overlay cannot skew the contrast sweep.
            await page.waitForTimeout(2400);
          }
          await exerciseMobileDrawer(page);
          // The pointer guide is a decorative hover affordance; park the cursor
          // off any control so it cannot contribute a fake contrast failure.
          await page.mouse.move(1, 1);
          await page.waitForTimeout(150);

          await page.evaluate(async () => {
            await document.fonts.ready;
            const height = document.body.scrollHeight;
            for (let y = 0; y < height; y += Math.max(320, window.innerHeight * 0.8)) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 30));
            }
            window.scrollTo(0, 0);
          });

          const result = await auditPage(page);
          expect(
            result.failures,
            `WCAG AA failures:\n${result.failures
              .map((f) => `${f.ratio}:1 (${f.color} on ${f.background}) "${f.text}" — ${f.selector}`)
              .join('\n')}`,
          ).toEqual([]);
          await expectNoHorizontalOverflow(page);
        });
      });
    }
  }
}