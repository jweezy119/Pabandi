import { test, expect } from '@playwright/test';

const SUITE_OBJECTS = [
  { id: 'obj_guests', pluralName: 'Guests', name: 'Guest', fields: [] },
  { id: 'obj_services', pluralName: 'Service Menu', name: 'Service Menu', fields: [] },
  { id: 'obj_appointments', pluralName: 'Appointments', name: 'Appointment', fields: [] },
  { id: 'obj_stylists', pluralName: 'Stylists & Chairs', name: 'Stylist / Chair', fields: [] },
  { id: 'obj_bridal', pluralName: 'Bridal & Events', name: 'Bridal / Event', fields: [] },
  { id: 'obj_waitlist', pluralName: 'Waitlist', name: 'Waitlist', fields: [] },
  { id: 'obj_reminders', pluralName: 'Reminders', name: 'Reminder', fields: [] },
];

const APPOINTMENT = {
  id: 'appt_1',
  data: {
    guest_name: 'Ayesha',
    guest_phone: '03001234567',
    service: 'Hair',
    stylist: 'Sana',
    chair: 'Chair 1',
    start_at: '2026-12-27',
    start_time: '10:00',
    end_time: '11:00',
    status: 'Deposit Pending',
    deposit_status: 'Pending',
    payment_mode: 'Raast',
    deposit_amount: 5000,
    deposit_paid: false,
    bridal_priority: false,
    ref_code: 'SL123',
    recovered_by_waitlist: false,
  },
  start_at: '2026-12-27',
  start_time: '10:00',
  end_time: '11:00',
  dateKey: '2026-12-27',
  status: 'Deposit Pending',
  depositStatus: 'DEPOSIT_PENDING',
  depositAmount: 5000,
  paymentMode: 'Raast',
  bridal: false,
  recoveredByWaitlist: false,
  refCode: 'SL123',
  canManage: true,
  role: 'BUSINESS_OWNER',
};

const DASHBOARD = {
  noShowShield: 92,
  chairUtilization: 78,
  recoveredRevenuePkr: 12000,
  rebookStreak: 4,
  depositProtectedPct: 75,
  bridalPipelineValue: 250000,
  counts: { scheduled: 1, completed: 0, noShows: 0, cancelled: 0, recovered: 0, paidDeposits: 0, pendingDeposits: 1, cashDeposits: 0 },
  waitlist: { waiting: 1, claimed: 0 },
};

const PROFILE = {
  plan: 'FREE_TRIAL',
  freePilotLimit: 3,
  pilotBookingsUsed: 1,
  perBookingFeePKR: 0,
  monthlyFeePKR: 0,
  prepaidCredits: 0,
  recoveryFeePercent: 10,
  billingStatus: 'PILOT',
  merchantDeposit: {
    raastId: 'RAAST001',
    iban: 'IBAN001',
    jazzCash: '0300-JazzCash',
    easyPaisa: '0300-EasyPaisa',
    accountTitle: 'Glow Beauty Studio',
  },
  pabandiCollection: {
    raastId: 'PABANDI-RAAST',
    iban: 'PABANDI-IBAN',
    accountTitle: 'Pabandi Billing',
  },
};

async function injectSalonAuth(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('pabandi_install_prompt_dismissed', '1');
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_1',
            email: 'qa-salon@example.com',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_1',
            firstName: 'QA',
            lastName: 'Salon',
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
            vertical: 'salon',
            enabledModules: ['contact', 'booking'],
            enabledFeatures: {
              contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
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
  });
}

async function mockSalonApi(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/salon/objects', (route) => route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } }));
  await page.route('**/api/v1/salon/board*', (route) =>
    route.fulfill({ json: { success: true, data: { date: '2026-12-27', appointments: [APPOINTMENT], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } } }),
  );
  await page.route('**/api/v1/salon/bridal', (route) => route.fulfill({ json: { success: true, data: { deals: [] } } }));
  await page.route('**/api/v1/salon/waitlist', (route) => route.fulfill({ json: { success: true, data: { entries: [] } } }));
  await page.route('**/api/v1/salon/dashboard', (route) => route.fulfill({ json: { success: true, data: DASHBOARD } }));
  await page.route('**/api/v1/salon/profile', (route) => route.fulfill({ json: { success: true, data: { profile: PROFILE } } }));
  await page.route('**/api/v1/salon/services', (route) => route.fulfill({ json: { success: true, data: { services: [] } } }));
  await page.route('**/crm/builder/objects/obj_appointments/records', (route) => {
    if (route.request().method() === 'POST') return route.fulfill({ json: { success: true, data: { id: 'appt_new' } } });
    return route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } });
  });
}

test.describe('Salon simple mode / ContactOS UX', () => {
  test('simple mode is default; advanced stats and tabs hide behind a persisted toggle', async ({ page }) => {
    await injectSalonAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');

    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
    await expect(page.getByText("Today's appointments")).toBeVisible();
    await expect(page.getByText('Ayesha')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Service categories' })).toBeVisible();
    await expect(page.getByTitle('Hair service')).toBeVisible();
    await expect(page.getByText('1 pending deposit')).toBeVisible();
    await expect(page.getByText('No-Show Shield')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bridal & Events' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Advanced / Full CRM' }).click();
    await expect(page.getByText('No-Show Shield')).toBeVisible();
    await expect(page.getByText('92%')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bridal & Events' })).toBeVisible();

    await page.reload();
    await expect(page.getByText('No-Show Shield')).toBeVisible();
    await page.getByRole('button', { name: 'Simple mode' }).click();
    await expect(page.getByText('No-Show Shield')).toHaveCount(0);
  });

  test('appointment card opens a details sheet with a primary action and overflow', async ({ page }) => {
    await injectSalonAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');

    await page.getByRole('button', { name: /Open details for Ayesha/ }).click();
    await expect(page.getByRole('heading', { name: 'Appointment details' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm deposit' })).toBeVisible();
    await expect(page.getByText('Protected deposit', { exact: true })).toBeVisible();

    await page.locator('summary', { hasText: 'More' }).click();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recover slot' })).toBeVisible();

    await page.getByRole('button', { name: 'Confirm deposit' }).click();
    await expect(page.getByRole('heading', { name: 'Protected deposit details' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm deposit received' })).toBeVisible();
  });

  test('new booking sheet has essentials first and optional details behind More details', async ({ page }) => {
    await injectSalonAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');

    await page.getByRole('button', { name: '+ New Booking' }).first().click();
    await expect(page.getByRole('heading', { name: 'New booking' })).toBeVisible();
    await expect(page.getByLabel('Guest name *')).toBeVisible();
    await expect(page.getByLabel('WhatsApp phone')).toBeVisible();
    await expect(page.getByLabel('Service *')).toBeVisible();
    await expect(page.getByText('Deposit mode')).toBeVisible();

    await page.getByRole('button', { name: 'More details' }).click();
    await expect(page.getByLabel('Color formula / history')).toBeVisible();
    await expect(page.getByLabel('Allergies')).toBeVisible();
    await expect(page.getByLabel('Notes')).toBeVisible();
    await expect(page.getByLabel('Rebook cadence')).toBeVisible();

    await page.getByLabel('Guest name *').fill('Noor');
    await page.getByLabel('Service *').fill('Balayage');
    await page.getByRole('button', { name: 'Add booking' }).click();
    await expect(page.getByText('Appointment added')).toBeVisible();
  });

  test('share booking link exposes the public magic link without CRM chrome', async ({ page }) => {
    await injectSalonAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');

    await page.getByRole('button', { name: 'Share booking link' }).first().click();
    await expect(page.getByRole('heading', { name: 'Share booking link' })).toBeVisible();
    await expect(page.getByText('/b/appt_1')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share on WhatsApp' })).toBeVisible();
  });

  test('no Auto Repair leakage and no horizontal overflow at phone or desktop widths', async ({ page }) => {
    await injectSalonAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');

    const body = (await page.locator('body').innerText()).toLowerCase();
    expect(body).not.toMatch(/repair bays|auto repair/);

    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
});