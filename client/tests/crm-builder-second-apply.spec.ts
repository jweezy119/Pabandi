import { test, expect, type Page } from '@playwright/test';

const OBJECT = {
  id: 'obj_repair_orders',
  name: 'Repair Order',
  pluralName: 'Repair Orders',
  icon: '🔧',
  color: '#C98A5A',
  blueprintId: 'auto_repair',
  fields: Array.from({ length: 27 }, (_, index) => ({
    id: `field_${index}`,
    name: index === 0 ? 'vin' : index === 1 ? 'year' : index === 2 ? 'make' : `field_${index}`,
    label: index === 0 ? 'VIN' : index === 1 ? 'Year' : index === 2 ? 'Make' : `Field ${index + 1}`,
    type: index === 1 ? 'number' : 'text',
    options: null,
    required: false,
    position: index,
  })),
  _count: { records: 0 },
};

const injectAuth = async (page: Page) => {
  await page.addInitScript(() => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ id: 'user_1', sub: 'user_1', exp }))}.sig`;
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
          token,
          refreshToken: 'test-refresh',
          isAuthenticated: true,
          wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
        },
        version: 0,
      }),
    );
  });
};

type Call = { method: string; path: string; body?: any };

function mockBuilderApi(page: Page, opts: { secondHasFields: boolean; records?: any[] }) {
  const calls: Call[] = [];
  let firstUse = 0;
  let objects: any[] = [OBJECT];
  let storedRecords: any[] = [...(opts.records ?? [])];

  page.route(/\/api\/v1\/businesses(\/|$|\?)/, async (route) => {
    return route.fulfill({ json: { success: true, data: [], activeBusinessId: null, orphanObjects: [] } });
  });

  page.route('**/api/v1/crm/builder/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const decoded = (() => {
      try {
        return decodeURIComponent(path);
      } catch {
        return path;
      }
    })();
    const method = request.method();
    let body: any = undefined;
    try {
      body = request.postDataJSON();
    } catch {
      /* no body */
    }
    calls.push({ method, path: decoded, body });

    if (method === 'GET' && decoded.endsWith('/crm/builder/objects')) {
      return route.fulfill({ json: { success: true, data: objects } });
    }
    if (method === 'GET' && decoded.endsWith('/crm/builder/progress')) {
      return route.fulfill({ json: { success: true, data: { xp: 0, badges: [] } } });
    }
    if (method === 'GET' && decoded.endsWith('/crm/builder/templates')) {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    if (method === 'GET' && /\/crm\/builder\/objects\/[^/]+\/records$/.test(decoded)) {
      return route.fulfill({ json: { success: true, data: storedRecords } });
    }
    if (method === 'POST' && /\/crm\/builder\/objects\/[^/]+\/records$/.test(decoded)) {
      const record = { id: `rec_${storedRecords.length + 1}`, data: body?.data ?? body ?? {} };
      storedRecords = [record, ...storedRecords];
      objects = objects.map((o) =>
        o.id === decoded.split('/').slice(-2)[0]
          ? { ...o, _count: { records: storedRecords.length } }
          : o,
      );
      return route.fulfill({ status: 201, json: { success: true, data: record } });
    }
    if (method === 'PATCH' && /\/crm\/builder\/objects\/[^/]+\/records\/[^/]+$/.test(decoded)) {
      const recId = decoded.split('/').pop()!;
      storedRecords = storedRecords.map((r) =>
        r.id === recId ? { ...r, data: { ...r.data, ...(body?.data ?? {}) } } : r,
      );
      const updated = storedRecords.find((r) => r.id === recId);
      return route.fulfill({ status: 200, json: { success: true, data: updated } });
    }
    if (method === 'POST' && decoded.endsWith('/crm/builder/templates/builtin:auto-repair/use')) {
      firstUse += 1;
      if (firstUse === 1) {
        objects = [OBJECT];
        return route.fulfill({ status: 201, json: { success: true, data: OBJECT } });
      }
      const data = opts.secondHasFields ? OBJECT : { ...OBJECT, fields: [] };
      return route.fulfill({ status: 200, json: { success: true, idempotent: true, data } });
    }
    return route.fulfill({ status: 404, json: { success: false, error: 'Not mocked' } });
  });
  return calls;
}

test.describe('Auto Repair blueprint idempotency (API/object-list level)', () => {
  test('second apply reuses the object with fields; no duplicate objects/fields or 27-input inline wall', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    const calls = mockBuilderApi(page, { secondHasFields: true });
    await injectAuth(page);
    await page.goto('/contact/builder');

    const apply = page.getByRole('button', { name: /Apply Auto Repair blueprint/i });
    await expect(apply).toBeVisible();
    await apply.click();
    await expect
      .poll(() => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/builtin:auto-repair/use')).length)
      .toBe(1);

    // No 27-field inline form wall rendered on object view
    await expect(page.getByRole('button', { name: '+ New Entry' })).toBeVisible();
    expect(await page.locator('input[type="text"]').count()).toBeLessThan(5);

    // Second apply after reload reuses the existing object
    await page.reload();
    await expect(page.getByRole('button', { name: /Apply Auto Repair blueprint/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Apply Auto Repair blueprint/i }).first().click();
    await expect
      .poll(() => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/builtin:auto-repair/use')).length)
      .toBe(2);

    const text = (await page.locator('body').innerText()).toLowerCase();
    expect(text).not.toContain('field 27');
    expect(pageErrors.filter((err) => !/localStorage.*Access is denied/i.test(err))).toEqual([]);
  });
});

test.describe('CrmRecordFormModal create and edit flow', () => {
  test('displays real field values (including legacy id-keyed records), creates a new entry, and edits it via modal', async ({ page }) => {
    const calls = mockBuilderApi(page, {
      secondHasFields: true,
      records: [
        // Legacy record keyed by field.id instead of field.name
        { id: 'rec_legacy', data: { field_0: '1HGCM82633A004352', field_1: 2021, field_2: 'Honda' } },
      ],
    });
    await injectAuth(page);
    await page.goto('/contact/builder');

    // Open Repair Orders directly from the Workspace Objects list
    await page.getByTestId('workspace-object-obj_repair_orders').click();
    await expect(page.getByText('1HGCM82633A004352')).toBeVisible();
    await expect(page.getByText('Honda')).toBeVisible();

    // Open + New Entry modal -> Essentials + More details
    await page.getByRole('button', { name: '+ New Entry' }).click();
    const dialog = page.getByRole('dialog', { name: /New Repair Order/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /More details/i })).toBeVisible();

    await dialog.getByLabel(/VIN/i).fill('5YJSA1E26MF123456');
    await dialog.getByLabel(/Year/i).fill('2023');
    await dialog.getByLabel(/Make/i).fill('Tesla');
    await dialog.getByRole('button', { name: '+ Add entry' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('5YJSA1E26MF123456')).toBeVisible();
    await expect(page.getByText('Tesla')).toBeVisible();

    const postCall = calls.find((c) => c.method === 'POST' && c.path.endsWith('/records'));
    expect(postCall?.body?.data).toMatchObject({
      vin: '5YJSA1E26MF123456',
      year: 2023,
      make: 'Tesla',
    });

    // Click row to edit in modal
    await page.getByText('5YJSA1E26MF123456').click();
    const editDialog = page.getByRole('dialog', { name: /Edit Repair Order/i });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel(/Make/i).fill('Tesla Motors');
    await editDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Tesla Motors')).toBeVisible();
  });
});
