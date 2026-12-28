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
    jazzCash: '',
    easyPaisa: '',
    accountTitle: 'Glow Beauty Studio',
  },
  pabandiCollection: {
    raastId: 'PABANDI-RAAST',
    iban: 'PABANDI-IBAN',
    accountTitle: 'Pabandi Billing',
  },
  whatsappTemplates: [],
};

async function injectAuth(page: import('@playwright/test').Page) {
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
  });
}

async function mockSalonApi(page: import('@playwright/test').Page) {
  let profile = PROFILE;
  await page.route('**/api/v1/salon/objects', (route) => route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } }));
  await page.route('**/api/v1/salon/calendar*', (route) => route.fulfill({ json: { success: true, data: { date: '2026-12-27', appointments: [APPOINTMENT], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } } }));
  await page.route('**/api/v1/salon/board', (route) => route.fulfill({ json: { success: true, data: { date: '2026-12-27', appointments: [APPOINTMENT], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } } }));
  await page.route('**/api/v1/salon/bridal', (route) => route.fulfill({ json: { success: true, data: { deals: [] } } }));
  await page.route('**/api/v1/salon/waitlist', (route) => route.fulfill({ json: { success: true, data: { entries: [] } } }));
  await page.route('**/api/v1/salon/dashboard', (route) => route.fulfill({ json: { success: true, data: DASHBOARD } }));
  await page.route('**/api/v1/salon/profile', async (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      profile = { ...profile, ...(body?.profile ?? {}) };
      return route.fulfill({ json: { success: true, data: { profile } } });
    }
    return route.fulfill({ json: { success: true, data: { profile } } });
  });
  await page.route('**/api/v1/salon/services', (route) => route.fulfill({ json: { success: true, data: { services: [] } } }));
}

test('edits, saves, persists, and uses a WhatsApp template', async ({ page }) => {
  await injectAuth(page);
  await mockSalonApi(page);
  await page.goto('/contact/salon');
  await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();

  const toggle = page.getByRole('button', { name: /Advanced|Simple mode/ }).first();
  await expect(toggle).toBeVisible();
  if ((await toggle.innerText()).includes('Advanced / Full CRM')) await toggle.click();
  await page.getByRole('button', { name: 'Sales / Money' }).first().click();
  await page.getByRole('menuitem', { name: 'Monetization' }).click();
  await expect(page.getByRole('heading', { name: 'WhatsApp templates' })).toBeVisible();

  const custom = 'Hi {{guestName}}, your {{service}} at {{salonName}} on {{dateTime}}. Deposit {{depositPKR}} ref {{refCode}} {{magicLink}}';
  const body = page.getByLabel('Booking confirmation English message');
  await body.fill(custom);
  await page.getByRole('button', { name: 'Save WhatsApp templates' }).click();
  await expect(page.getByText('WhatsApp templates saved.').first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
  await page.getByRole('button', { name: 'Sales / Money' }).first().click();
  await page.getByRole('menuitem', { name: 'Monetization' }).click();
  await expect(page.getByLabel('Booking confirmation English message')).toHaveValue(custom);

  await page.getByRole('button', { name: 'Sales / Money' }).first().click();
  await page.getByRole('menuitem', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: /Open details for Ayesha/ }).first().click();
  await page.getByRole('button', { name: 'WhatsApp' }).first().click();
  await expect(page.getByRole('heading', { name: 'WhatsApp message' })).toBeVisible();
  await expect(page.getByText('Message preview')).toBeVisible();
  await expect(page.getByText(/Hi Ayesha, your Hair at Glow Beauty Studio on 2026-12-27 at 10:00\. Deposit PKR 5,000 ref SL123/)).toBeVisible();
  await expect(page.getByText(/b\/appt_1/).first()).toBeVisible();
});

test('flags unknown variables and blocks saving', async ({ page }) => {
  await injectAuth(page);
  await mockSalonApi(page);
  await page.goto('/contact/salon');
  const toggle = page.getByRole('button', { name: /Advanced|Simple mode/ }).first();
  await expect(toggle).toBeVisible();
  if ((await toggle.innerText()).includes('Advanced / Full CRM')) await toggle.click();
  await page.getByRole('button', { name: 'Sales / Money' }).first().click();
  await page.getByRole('menuitem', { name: 'Monetization' }).click();

  await page.getByLabel('Booking confirmation English message').fill('Hi {{guestName}} and {{notAVariable}}');
  await expect(page.getByText(/Unknown variable\(s\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save WhatsApp templates' })).toBeDisabled();
});