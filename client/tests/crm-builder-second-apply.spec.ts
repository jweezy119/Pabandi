import { test, expect } from '@playwright/test';

const FIELDS = Array.from({ length: 27 }, (_, index) => ({
  id: `field_${index}`,
  name: `field_${index}`,
  label: index === 0 ? 'VIN' : index === 1 ? 'Year' : index === 2 ? 'Make' : index === 3 ? 'Model' : `Field ${index + 1}`,
  type: index === 1 ? 'number' : 'text',
  options: null,
  required: false,
  position: index,
}));

const OBJECT = {
  id: 'obj_repair_orders',
  name: 'Repair Order',
  pluralName: 'Repair Orders',
  icon: '🔧',
  color: '#C98A5A',
  fields: FIELDS,
  _count: { records: 0 },
};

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

async function mockBuilderApi(page: import('@playwright/test').Page, secondHasFields: boolean) {
  let firstUse = 0;
  await page.route('**/api/v1/crm/builder/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const decodedPath = (() => {
      try {
        return decodeURIComponent(path);
      } catch {
        return path;
      }
    })();

    if (request.method() === 'GET' && path.endsWith('/crm/builder/objects')) {
      return route.fulfill({ json: { success: true, data: [OBJECT] } });
    }
    if (request.method() === 'GET' && path.endsWith('/crm/builder/progress')) {
      return route.fulfill({ json: { success: true, data: { xp: 0, badges: [] } } });
    }
    if (request.method() === 'GET' && path.endsWith('/crm/builder/templates')) {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    if (request.method() === 'GET' && /\/crm\/builder\/objects\/[^/]+\/records$/.test(path)) {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    if (request.method() === 'POST' && decodedPath.endsWith('/crm/builder/templates/builtin:auto-repair/use')) {
      firstUse += 1;
      if (firstUse === 1) {
        return route.fulfill({ status: 201, json: { success: true, data: OBJECT } });
      }
      const data = secondHasFields ? OBJECT : { ...OBJECT, fields: [] };
      return route.fulfill({ status: 200, json: { success: true, idempotent: true, data } });
    }

    return route.fulfill({ status: 404, json: { success: false, error: 'Not mocked' } });
  });
}

async function injectAuth(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_1',
            email: 'qa-builder@example.com',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_1',
            firstName: 'QA',
            lastName: 'Builder',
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

test.describe('Auto Repair blueprint idempotency', () => {
  test('second apply reuses the object with fields and does not crash', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await mockBuilderApi(page, true);
    await injectAuth(page);

    await page.goto('/contact/builder');
    const apply = page.getByRole('button', { name: /Apply Auto Repair blueprint/i });
    await expect(apply).toBeVisible();
    await apply.click();

    await expect(page.getByText(/27 details/)).toBeVisible();
    await expect(page.getByText('VIN decode (NHTSA)')).toBeVisible();

    // Reload to step 0, then apply again against the existing object.
    await page.goto('/contact/builder');
    await expect(page.getByRole('button', { name: /Apply Auto Repair blueprint/i })).toBeVisible();
    await page.getByRole('button', { name: /Apply Auto Repair blueprint/i }).click();

    await expect(page.getByText('VIN decode (NHTSA)')).toBeVisible();
    await expect(page.getByLabel('VIN').first()).toBeVisible();
    expect(pageErrors.filter((message) => /reading 'map'|Cannot read properties of undefined/.test(message))).toEqual([]);
  });

  test('second apply with a fields-less reused object shows the empty state instead of crashing', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await mockBuilderApi(page, false);
    await injectAuth(page);

    await page.goto('/contact/builder');
    const apply = page.getByRole('button', { name: /Apply Auto Repair blueprint/i });
    await expect(apply).toBeVisible();
    await apply.click();
    await expect(page.getByText(/27 details/)).toBeVisible();

    await page.goto('/contact/builder');
    await expect(page.getByRole('button', { name: /Apply Auto Repair blueprint/i })).toBeVisible();
    await page.getByRole('button', { name: /Apply Auto Repair blueprint/i }).click();

    await expect(page.getByText('This object has no details yet')).toBeVisible();
    expect(pageErrors.filter((message) => /reading 'map'|Cannot read properties of undefined/.test(message))).toEqual([]);
  });

  test('Home Services and Salon one-click apply reuse their objects', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const uses = { home: 0, salon: 0 };

    await page.route('**/api/v1/crm/builder/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const decoded = safeDecode(path);

      if (request.method() === 'GET' && path.endsWith('/crm/builder/objects')) {
        return route.fulfill({ json: { success: true, data: [HOME_OBJECT, SALON_OBJECT] } });
      }
      if (request.method() === 'GET' && path.endsWith('/crm/builder/progress')) {
        return route.fulfill({ json: { success: true, data: { xp: 0, badges: [] } } });
      }
      if (request.method() === 'GET' && path.endsWith('/crm/builder/templates')) {
        return route.fulfill({ json: { success: true, data: [] } });
      }
      if (request.method() === 'GET' && /\/crm\/builder\/objects\/[^/]+\/records$/.test(path)) {
        return route.fulfill({ json: { success: true, data: [] } });
      }
      if (request.method() === 'POST' && decoded.endsWith('/crm/builder/templates/builtin:home-services/use')) {
        uses.home += 1;
        const data = uses.home === 1 ? HOME_OBJECT : { ...HOME_OBJECT, fields: HOME_OBJECT.fields };
        return route.fulfill({
          status: uses.home === 1 ? 201 : 200,
          json: { success: true, idempotent: uses.home > 1, data },
        });
      }
      if (request.method() === 'POST' && decoded.endsWith('/crm/builder/templates/builtin:salon/use')) {
        uses.salon += 1;
        const data = uses.salon === 1 ? SALON_OBJECT : { ...SALON_OBJECT, fields: SALON_OBJECT.fields };
        return route.fulfill({
          status: uses.salon === 1 ? 201 : 200,
          json: { success: true, idempotent: uses.salon > 1, data },
        });
      }
      return route.fulfill({ status: 404, json: { success: false, error: 'Not mocked' } });
    });

    await injectAuth(page);
    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Home Services blueprint/i }).click();
    await expect(page.getByText(/29 details/)).toBeVisible();

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Salon & Beauty blueprint/i }).click();
    await expect(page.getByText(/23 details/)).toBeVisible();

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Home Services blueprint/i }).click();
    await expect(page.getByText(/29 details/)).toBeVisible();

    await page.goto('/contact/builder');
    await page.getByRole('button', { name: /Apply Salon & Beauty blueprint/i }).click();
    await expect(page.getByText(/23 details/)).toBeVisible();

    expect(uses.home).toBe(2);
    expect(uses.salon).toBe(2);
    expect(pageErrors.filter((message) => /reading 'map'|Cannot read properties of undefined/.test(message))).toEqual([]);
  });
});