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

const DEAL = {
  id: 'deal_1',
  data: {
    guest_name: 'Zara',
    guest_phone: '03007654321',
    event_date: '2027-02-14',
    package_items: 'Hair + makeup',
    trial_date: '2026-12-20',
    total_pkr: 250000,
    advance_deposit: 50000,
    balance: 200000,
    pipeline_stage: 'Trial',
  },
  stage: 'Trial',
  eventDate: '2027-02-14',
  totalPkr: 250000,
  advanceDeposit: 50000,
  balance: 200000,
};

const WAITLIST = {
  id: 'wl_1',
  data: {
    guest_name: 'Bilal',
    guest_phone: '03001112233',
    desired_service: 'Bridal makeup',
    desired_stylist: 'Sana',
    preferred_window: 'Saturday 4–6pm',
    last_minute: true,
    status: 'Waiting',
  },
  status: 'Waiting',
  lastMinute: true,
  preferredWindow: 'Saturday 4–6pm',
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

async function injectAuth(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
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

async function mockSalonApi(page: import('@playwright/test').Page, initialObjects: any[] = SUITE_OBJECTS) {
  let currentObjects = initialObjects;
  await page.route('**/api/v1/salon/objects', (route) => route.fulfill({ json: { success: true, data: { objects: currentObjects } } }));
  await page.route('**/api/v1/salon/calendar*', (route) => route.fulfill({ json: { success: true, data: { date: '2026-12-27', appointments: [APPOINTMENT], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } } }));
  await page.route('**/api/v1/salon/bridal', (route) => route.fulfill({ json: { success: true, data: { deals: [DEAL] } } }));
  await page.route('**/api/v1/salon/waitlist', (route) => route.fulfill({ json: { success: true, data: { entries: [WAITLIST] } } }));
  await page.route('**/api/v1/salon/dashboard', (route) => route.fulfill({ json: { success: true, data: DASHBOARD } }));
  await page.route('**/api/v1/salon/profile', (route) => route.fulfill({ json: { success: true, data: { profile: PROFILE } } }));
  await page.route('**/api/v1/salon/services', (route) => route.fulfill({ json: { success: true, data: { services: [] } } }));
  await page.route('**/api/v1/crm/builder/templates/builtin:salon-suite/use', (route) => {
    if (route.request().method() === 'POST') {
      currentObjects = SUITE_OBJECTS;
      return route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS, created: 0, reused: 7, idempotent: true } } });
    }
    return route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } });
  });
}

test.describe('Salon & Beauty suite', () => {
  test('renders the chair board, bridal kanban and separate Pabandi billing without wallet/escrow wording', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await injectAuth(page);
    await mockSalonApi(page);
    page.on('response', (r) => { if (r.url().includes('/salon/')) console.log('SALON RESP', r.status(), r.url()); });

    await page.goto('/contact/salon');
    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
    await expect(page.getByText('Upcoming appointments')).toBeVisible();
    await expect(page.getByText('Ayesha').first()).toBeVisible();
    await expect(page.getByText('Pending deposits')).toBeVisible();
    await expect(page.getByText('No-Show Shield')).toHaveCount(0);

    await page.getByRole('button', { name: 'Advanced / Full CRM' }).click();
    await expect(page.getByText('No-Show Shield')).toBeVisible();
    await expect(page.getByText('92%')).toBeVisible();

    await page.getByRole('button', { name: 'Calendar / Appointments' }).first().click();
    await page.getByRole('menuitem', { name: 'Bridal & Events' }).click();
    await expect(page.getByText('Zara')).toBeVisible();
    await expect(page.getByText(/trial/i).first()).toBeVisible();

    await page.getByRole('button', { name: 'Sales / Money' }).first().click();
    await page.getByRole('menuitem', { name: 'Deposits & Invoices' }).click();
    await expect(page.getByText('Pabandi Billing & protected deposits')).toBeVisible();
    await expect(page.getByText('Pabandi never holds or fronts PKR').first()).toBeVisible();

    const body = (await page.locator('main').last().innerText()).toLowerCase();
    expect(body).not.toMatch(/escrow|solana|\bwallet\b|\bpab\b/);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(pageErrors.filter((error) => !/localStorage.*Access is denied/i.test(error))).toEqual([]);
  });

  test('applies the suite idempotently from the empty state', async ({ page }) => {
    await injectAuth(page);
    await mockSalonApi(page, []);
    await page.goto('/contact/salon');
    await expect(page.getByText('Salon & Beauty suite not applied')).toBeVisible();
    await page.getByRole('button', { name: 'Apply the suite' }).click();
    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
    await expect(page.getByText('Ayesha').first()).toBeVisible();
  });

});


test('cancel releases the slot and exposes the generated waitlist link', async ({ page }) => {
  await injectAuth(page);
  await mockSalonApi(page);
  await page.route('**/api/v1/salon/appointments/appt_1/action', (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    return route.fulfill({ json: { success: true, data: { id: 'appt_1', data: { ...APPOINTMENT.data, status: 'Cancelled', recovery_status: 'Open', recovery_link: 'https://wa.me/923001234567?text=Slot%20released' } } } });
  });
  await page.addInitScript(() => localStorage.setItem('pabandi_install_prompt_dismissed', '1'));
  await page.goto('/contact/salon');
  await page.getByRole('button', { name: /Open details for Ayesha/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Appointment details' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel & recover slot' }).first().click();
  await expect(page.getByRole('heading', { name: 'Cancel and recover slot' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel & release slot' }).click();
  await expect(page.getByText(/wa\.me\//).first()).toBeVisible();
});

test('WhatsApp composer shows the full booking confirmation with protected deposit and magic link', async ({ page }) => {
  await injectAuth(page);
  await mockSalonApi(page);
  await page.addInitScript(() => localStorage.setItem('pabandi_install_prompt_dismissed', '1'));
  await page.goto('/contact/salon');
  await page.getByRole('button', { name: /Open details for Ayesha/ }).first().click();
  await page.getByRole('button', { name: 'WhatsApp' }).first().click();
  await expect(page.getByText('Message preview')).toBeVisible();
  await expect(page.getByText(/Hair/).first()).toBeVisible();
  await expect(page.getByText(/2026-12-27/).first()).toBeVisible();
  await expect(page.getByText(/PKR 5,000/).first()).toBeVisible();
  await expect(page.getByText(/SL123/).first()).toBeVisible();
  await expect(page.getByText(/\/b\/appt_1/).first()).toBeVisible();
});

test('salon setup saves merchant account and top services', async ({ page }) => {
  const profileCalls: any[] = [];
  const serviceCalls: any[] = [];
  await page.route('**/api/v1/salon/profile', async (route) => {
    if (route.request().method() === 'PUT') {
      profileCalls.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: true, data: { profile: route.request().postDataJSON().profile } } });
    }
    return route.fulfill({ json: { success: true, data: { profile: { merchantDeposit: {}, walletProvider: 'Raast / Bank' } } } });
  });
  await page.route('**/api/v1/salon/services', async (route) => {
    if (route.request().method() === 'PUT') {
      serviceCalls.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: true, data: { services: route.request().postDataJSON().services } } });
    }
    return route.fulfill({ json: { success: true, data: { services: [] } } });
  });

  await injectAuth(page);
  await page.goto('/contact/settings/salon-setup');
  await expect(page.getByRole('heading', { name: /Salon & Beauty Setup/ })).toBeVisible();
  await page.getByPlaceholder('Glow Beauty Studio').fill('Glow Beauty Studio');
  await page.getByPlaceholder('0300-1234567').first().fill('0300-1234567');
  const firstRow = page.locator('table tbody tr').first();
  await firstRow.getByPlaceholder('Girls haircut').fill('Girls haircut');
  await firstRow.getByPlaceholder('Girls haircut').count().then(() => {});
  // Price and duration are the numeric inputs in the first row.
  const numericInputs = firstRow.locator('input[type="number"]');
  await numericInputs.nth(0).fill('3500');
  await numericInputs.nth(1).fill('45');
  await page.getByRole('button', { name: 'Save setup' }).first().click();
  await expect(page.getByText(/Salon setup saved/)).toBeVisible();
  expect(profileCalls).toHaveLength(1);
  expect(profileCalls[0].profile.merchantDeposit.accountTitle).toBe('Glow Beauty Studio');
  expect(profileCalls[0].profile.merchantDeposit.raastId).toBe('0300-1234567');
  expect(serviceCalls).toHaveLength(1);
  expect(serviceCalls[0].services[0].service_name).toBe('Girls haircut');
  expect(serviceCalls[0].services[0].price_pkr).toBe(3500);
  expect(serviceCalls[0].services[0].duration_min).toBe(45);
});


test('Pabandi billing submits a top-up and confirms the receipt separately', async ({ page }) => {
  let requestId = 'btr_test_1';
  await page.route('**/api/v1/salon/profile', async (route) => {
    if (route.request().method() === 'PUT') return route.fulfill({ json: { success: true, data: { profile: {} } } });
    return route.fulfill({ json: { success: true, data: { profile: {
      plan: 'FREE_TRIAL', billingStatus: 'PILOT', freePilotLimit: 3, pilotBookingsUsed: 1,
      perBookingFeePKR: 0, monthlyFeePKR: 0, prepaidCredits: 0, recoveryFeePercent: 10,
      pabandiCollection: { accountTitle: 'Pabandi Billing', raastId: 'PAB-RAAST', iban: 'PAB-IBAN' },
      billingRequests: [],
    } } } });
  });
  await page.route('**/api/v1/salon/billing/topup', async (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ json: { success: true, data: { request: { id: requestId, amountPkr: 10000, pack: 'PKR 10,000', receiptFileName: 'receipt.jpg', status: 'PENDING_REVIEW', createdAt: new Date().toISOString() } } } });
    }
    return route.fulfill({ json: { success: true, data: { profile: {} } } });
  });
  await page.route('**/api/v1/salon/billing/topup/*/confirm', (route) => route.fulfill({ json: { success: true, data: { request: { id: requestId, amountPkr: 10000, pack: 'PKR 10,000', receiptFileName: 'receipt.jpg', status: 'CREDITED', createdAt: new Date().toISOString() }, profile: { prepaidCredits: 10000 } } } }));

  await injectAuth(page);
  await page.goto('/contact/settings/salon-billing');
  await expect(page.getByRole('heading', { name: 'Pabandi Billing' })).toBeVisible();
  await page.getByPlaceholder('receipt.jpg').fill('receipt.jpg');
  await page.getByRole('button', { name: 'Request top-up' }).click();
  await expect(page.getByText(/PKR 10,000 · PKR 10,000/)).toBeVisible();
  await expect(page.getByText('PENDING_REVIEW')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm receipt' }).click();
  await expect(page.getByText('CREDITED')).toBeVisible();
});

test('coordinator loads for an owner without auth failures', async ({ page }) => {
  await page.route('**/api/v1/coordinator/work-orders**', (route) => route.fulfill({ json: { success: true, data: [{ id: 'wo_1', customerName: 'Ayesha', service: 'Hair', status: 'PENDING', priority: 'NORMAL' }] } }));
  await page.route('**/api/v1/coordinator/technicians', (route) => route.fulfill({ json: { success: true, data: [{ id: 'tech_1', name: 'Sana', active: true }] } }));
  await injectAuth(page);
  await page.goto('/coordinator', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Today').first()).toBeVisible();
  await expect(page.getByText('All work').first()).toBeVisible();
});

test('coordinator shows a recoverable error when the API returns 403', async ({ page }) => {
  await page.route('**/api/v1/coordinator/work-orders**', (route) => route.fulfill({ status: 403, json: { success: false, error: 'Owner or coordinator permission required' } }));
  await page.route('**/api/v1/coordinator/technicians', (route) => route.fulfill({ status: 403, json: { success: false, error: 'Owner or coordinator permission required' } }));
  await injectAuth(page);
  await page.goto('/coordinator');
  await expect(page.getByText(/could not load your work orders/i)).toBeVisible();
});

test.describe('Salon Magic Link', () => {
  test('shows merchant protected deposit details and records a ref code without crypto wording', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('**/api/v1/public/magic/appt_salon_1**', (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ json: { success: true, data: { depositStatus: 'DEPOSIT_PENDING', refCode: 'SL123' } } });
      }
      return route.fulfill({
        json: {
          success: true,
          data: {
            type: 'salon_appointment',
            id: 'appt_salon_1',
            title: 'Hair',
            description: 'Ayesha · Sana · 2026-12-27 10:00 – 11:00',
            amount: 5000,
            currency: 'PKR',
            pkrAmount: 5000,
            status: 'Deposit Pending',
            isPaid: false,
            depositStatus: 'DEPOSIT_PENDING',
            paymentMode: 'Raast',
            depositAmount: 5000,
            guest: { name: 'Ayesha', phone: '03001234567' },
            stylist: 'Sana',
            when: '2026-12-27 10:00 – 11:00',
            bridal: false,
            protectedDeposit: true,
            pabandiHoldsFunds: false,
            merchantDeposit: {
              raastId: 'RAAST001',
              iban: 'IBAN001',
              jazzCash: null,
              easyPaisa: null,
              accountTitle: 'Glow Beauty Studio',
            },
            refCode: 'SL123',
            whatsappShareText: 'Pay the merchant directly. Ref SL123.',
            whatsappShareUrl: 'https://wa.me/?text=Pay%20the%20merchant%20directly.%20Ref%20SL123.',
            business: { id: 'biz_1', name: 'Glow Beauty Studio', logoUrl: null, slug: 'glow', trustScore: 85, isVerified: true },
            client: { id: null, name: 'Ayesha', email: null, phone: '03001234567' },
          },
        },
      });
    });

    await page.goto('/b/appt_salon_1');
    await expect(page.getByText('Protected Deposit', { exact: true })).toBeVisible();
    await expect(page.getByText('Pay the merchant directly')).toBeVisible();
    await expect(page.getByText('RAAST001')).toBeVisible();
    await expect(page.getByText('SL123')).toBeVisible();
    await expect(page.getByRole('heading', { name: /I’ve paid/ })).toBeVisible();
    await expect(page.getByLabel('Upload receipt or reference')).toBeVisible();

    const body = (await page.locator('body').innerText()).toLowerCase();
    expect(body).not.toMatch(/escrow|solana|\bwallet\b|\bpab\b/);

    await page.getByPlaceholder('Enter the ref code from the salon').fill('SL123');
    await page.getByRole('button', { name: /I’ve paid — send reference/ }).click();
    await expect(page.getByText(/Reference received/)).toBeVisible();
    expect(pageErrors.filter((error) => !/localStorage.*Access is denied/i.test(error))).toEqual([]);
  });

  test('minimal CRUD page lists and edits a service entry', async ({ page }) => {
    await injectAuth(page);
    await mockSalonApi(page);
    await page.route('**/api/v1/salon/crud/services', (route) => route.fulfill({
      json: {
        success: true,
        data: {
          object: { id: 'obj_services', pluralName: 'Service Menu', fields: [] },
          records: [{ id: 'rec_1', data: { service_name: 'Haircut', category: 'Hair', price_pkr: 500, duration_min: 30, active: true } }],
        },
      },
    }));
    await page.route('**/api/v1/salon/crud/services/rec_1', (route) => route.fulfill({
      json: { success: true, data: { record: { id: 'rec_1', data: { service_name: 'Haircut', category: 'Hair', price_pkr: 600, duration_min: 30, active: true } } } },
    }));
    await page.goto('/contact/salon/crud');
    await expect(page.getByText('Salon setup')).toBeVisible();
    await expect(page.getByText('Haircut')).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByLabel('Service name')).toHaveValue('Haircut');
  });

  test('owner claim route validates the token and starts an owner session', async ({ page }) => {
    await mockSalonApi(page);
    await page.route('**/api/v1/auth/me', (route) => route.fulfill({
      json: { success: true, data: { user: { id: 'owner_1', email: 'owner@example.com', role: 'OWNER', businessId: 'biz_1', profileType: 'SERVICE_BUSINESS', preferredMode: 'business' } } },
    }));
    await page.route('**/api/v1/salon-claim/owner-claim/claim_token_123/redeem', (route) => route.fulfill({
      json: {
        success: true,
        data: {
          user: { id: 'owner_1', email: 'owner@example.com', firstName: 'Amina', lastName: 'Owner', role: 'OWNER', businessId: 'biz_1', profileType: 'SERVICE_BUSINESS', preferredMode: 'business' },
          token: 'access_1',
          refreshToken: 'refresh_1',
        },
      },
    }));
    await page.goto('/claim/claim_token_123?biz=biz_1');
    await expect(page).toHaveURL('/contact/salon');
    await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
  });

  test('owner claim generator creates a one-time link with a WhatsApp prefilled message', async ({ page }) => {
    await injectAuth(page);
    await mockSalonApi(page);
    await page.route('**/api/v1/salon/owner-claim', (route) => route.fulfill({
      json: {
        success: true,
        data: {
          token: 'claim_token_123',
          pin: '123456',
          claim: { id: 'ocl_1', expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(), phoneOnly: false },
          link: 'https://pabandi.test/claim/claim_token_123?biz=biz_1',
        },
      },
    }));
    await page.goto('/contact/settings/salon-setup');
    await expect(page.getByText('Owner claim link')).toBeVisible();
    const claimCard = page.locator('.clay-card').filter({ hasText: 'Owner claim link' });
    const body = (await claimCard.innerText()).toLowerCase();
    expect(body).not.toMatch(/\bwallets?\b|escrow|solana|\bpabs?\b|\bpda\b/i);
    await page.getByRole('button', { name: 'Create claim link' }).click();
    await expect(page.getByText('Claim link', { exact: true })).toBeVisible();
    const href = await page.getByRole('link', { name: /Share on WhatsApp/ }).getAttribute('href');
    expect(href).toBeTruthy();
    expect(href!).toContain('wa.me');
    expect(decodeURIComponent(href!)).toContain('claim_token_123');
  });

  test('mobile install prompt offers Add to Home Screen after the salon loads', async ({ page }) => {
    await injectAuth(page);
    await mockSalonApi(page);
    await page.goto('/contact/salon');
    await expect(page.getByText('Add Pabandi Salon to your Home Screen')).toBeVisible();
  });

  test('owner login hides social/wallet paths and offers password, email code and phone + PIN', async ({ page }) => {
    await page.goto('/contact/salon/login');
    await expect(page.getByText('Salon owner sign-in')).toBeVisible();
    const body = (await page.locator('body').innerText()).toLowerCase();
    expect(body).not.toMatch(/google|apple|github|facebook|\bmeta\b|connect wallet|0 \bpab\b|\bwallets?\b|escrow|solana|\bpda\b/i);
    await expect(page.getByRole('button', { name: /Password/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Email code/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Phone \+ PIN/ })).toBeVisible();
    await page.getByRole('button', { name: /Email code/ }).click();
    await expect(page.getByPlaceholder(/owner@example.com/i)).toBeVisible();
  });
});
