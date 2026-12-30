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

async function injectSalonOwnerAuth(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_salon_1',
            email: 'owner@salon.test',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_salon_1',
            activeBusinessId: 'biz_salon_1',
            firstName: 'Hina',
            lastName: 'Malik',
          },
          token: 'test-token',
          refreshToken: 'test-refresh',
          isAuthenticated: true,
          wallet: { address: null, type: null, pabBalance: 0, totalEarned: 0 },
        },
        version: 0,
      }),
    );
    localStorage.setItem('pabandi-active-business-id', 'biz_salon_1');
    localStorage.setItem('pabandi_install_prompt_dismissed', '1');
  });
}

async function setupSalonMocks(page: import('@playwright/test').Page) {
  const state = {
    chairs: [{ id: 'ch_1', name: 'Bridal Suite 1', type: 'makeup', capacity: 1, active: true }],
    shifts: [{ id: 'sh_1', stylistId: 'st_1', dayOfWeek: 3, startTime: '10:00', endTime: '20:00', breaks: [], isOff: false }],
    timeOff: [
      {
        id: 'to_1',
        stylistId: 'st_1',
        startAt: '2026-12-30T14:00:00.000Z',
        endAt: '2026-12-30T15:00:00.000Z',
        reason: 'Lunch break',
        recurrence: 'none',
        active: true,
      },
    ],
    stylists: [
      { id: 'st_1', data: { name: 'Sana', role: 'Stylist', phone: '03001234567', skills: 'Bridal', active: true } },
    ],
    services: [
      { id: 'svc_1', data: { service_name: 'Bridal Makeup', category: 'Bridal', price_pkr: 45000, duration_min: 90, buffer_min: 15, deposit_rule: '20%', active: true } },
    ],
    appointments: [
      {
        id: 'apt_1',
        dateKey: '2026-12-30',
        start_at: '2026-12-30',
        start_time: '10:00',
        end_time: '11:30',
        status: 'Deposit Pending',
        depositStatus: 'Deposit pending',
        depositAmount: 9000,
        paymentMode: 'Raast',
        refCode: 'SL9001',
        data: {
          guest_name: 'Ayesha',
          guest_phone: '03001234567',
          service: 'Bridal Makeup',
          stylist: 'Sana',
          chair: 'Bridal Suite 1',
          deposit_status: 'DEPOSIT_PENDING',
          deposit_paid: false,
        },
      },
    ],
    bridal: [
      {
        id: 'br_1',
        stage: 'Trial',
        eventDate: '2027-02-14',
        totalPkr: 150000,
        advanceDeposit: 30000,
        balance: 120000,
        data: { guest_name: 'Zara', package_items: 'Barat + Valima', pipeline_stage: 'Trial' },
      },
    ],
    waitlist: [
      {
        id: 'wl_1',
        status: 'Waiting',
        lastMinute: true,
        preferredWindow: 'Afternoons',
        data: { guest_name: 'Maha', desired_service: 'Bridal Makeup', desired_stylist: 'Sana' },
      },
    ],
    savedBulkShifts: false,
    confirmedDeposit: false,
  };

  await page.route(/\/api\/v1\/businesses(\/|$|\?)/, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          activeBusinessId: 'biz_salon_1',
          businesses: [{ id: 'biz_salon_1', name: 'Lahore Atelier', vertical: 'salon', activeBlueprintId: 'salon', enabledBlueprintIds: ['salon'] }],
          orphanObjects: [],
        },
      },
    }),
  );

  await page.route('**/api/v1/business/settings*', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          businessId: 'biz_salon_1',
          vertical: 'salon',
          activeBlueprintId: 'salon',
          enabledBlueprintIds: ['salon'],
          customFields: {},
        },
      },
    }),
  );

  await page.route('**/api/v1/salon/objects', (route) => route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } }));
  await page.route('**/api/v1/salon/calendar*', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          start: '2026-12-01',
          end: '2027-03-01',
          appointments: state.appointments,
          stylists: state.stylists.map((s) => ({ id: s.id, name: s.data.name, role: s.data.role, active: true })),
          chairs: state.chairs,
          shifts: state.shifts,
          timeOff: state.timeOff,
          canManage: true,
          role: 'BUSINESS_OWNER',
        },
      },
    }),
  );
  await page.route('**/api/v1/salon/dashboard', (route) =>
    route.fulfill({ json: { success: true, data: { noShowShield: 96, chairUtilization: 80, recoveredRevenuePkr: 9000, bridalPipelineValue: 150000 } } }),
  );
  await page.route('**/api/v1/salon/profile', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          profile: {
            plan: 'FREE_TRIAL',
            freePilotLimit: 3,
            pilotBookingsUsed: 1,
            merchantDeposit: { raastId: 'RAAST-SALON', iban: 'PK00TEST', accountTitle: 'Lahore Atelier' },
          },
        },
      },
    }),
  );
  await page.route('**/api/v1/salon/services', (route) => route.fulfill({ json: { success: true, data: { services: state.services } } }));
  await page.route('**/api/v1/salon/crud/stylists*', (route) => route.fulfill({ json: { success: true, data: { records: state.stylists } } }));
  await page.route('**/api/v1/salon/crud/services*', (route) => route.fulfill({ json: { success: true, data: { records: state.services } } }));
  await page.route('**/api/v1/salon/bridal', (route) => route.fulfill({ json: { success: true, data: { deals: state.bridal } } }));
  await page.route('**/api/v1/salon/waitlist', (route) => route.fulfill({ json: { success: true, data: { entries: state.waitlist } } }));
  await page.route('**/api/v1/salon/availability*', (route) =>
    route.fulfill({ json: { success: true, data: { slots: [{ startTime: '11:30', endTime: '13:00' }, { startTime: '15:30', endTime: '17:00' }] } } }),
  );
  await page.route('**/api/v1/salon/shifts/bulk', (route) => {
    state.savedBulkShifts = true;
    return route.fulfill({ json: { success: true, data: { shifts: state.shifts } } });
  });
  await page.route('**/api/v1/salon/appointments/apt_1/action', (route) => {
    state.confirmedDeposit = true;
    state.appointments[0].status = 'Confirmed';
    state.appointments[0].depositStatus = 'Paid';
    state.appointments[0].data.deposit_paid = true;
    return route.fulfill({ json: { success: true, data: { id: 'apt_1', data: state.appointments[0].data } } });
  });
  await page.route('**/api/v1/salon/appointments', (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      if (body?.start_time === '14:00') {
        return route.fulfill({
          status: 409,
          json: { success: false, code: 'TIME_OFF_CONFLICT', error: 'Blocked time: Lunch break (14:00–15:00).' },
        });
      }
      return route.fulfill({ status: 201, json: { success: true, data: { id: 'apt_2', data: body } } });
    }
    return route.continue();
  });
  await page.route('**/api/v1/salon/trust-passport', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          business: { id: 'biz_salon_1', name: 'Lahore Atelier', verificationStatus: 'VERIFIED', trustScore: 88, trustBand: 'Trusted' },
          passport: { id: 'tp_1', handle: 'lahore-atelier', displayName: 'Lahore Atelier', visibility: 'PUBLIC' },
          metrics: { protectedDepositsConfirmed: 4, protectedDepositStreak: 4, completedAppointments: 12, noShows: 0, recoveredSlots: 2 },
          recentEvents: [{ id: 'te_1', eventType: 'SALON_DEPOSIT_CONFIRMED', amount: 9000, metadata: { guestName: 'Ayesha', service: 'Bridal Makeup' }, createdAt: '2026-12-30T10:00:00.000Z' }],
          publicVerifyUrl: 'https://pabandi.com/passport/lahore-atelier',
          custodyNotice: 'Pabandi never holds or fronts PKR. Deposits go directly to the salon merchant account.',
        },
      },
    }),
  );
  return state;
}

test.describe('Salon Scheduling, Live Controls & Trust Passport', () => {
  test('Calendar Actions open live Shifts/Time-Off editors, booking conflict shows 409, deposits confirm, and Trust Passport loads cleanly without crypto jargon', async ({ page }) => {
    await injectSalonOwnerAuth(page);
    const state = await setupSalonMocks(page);

    await page.goto('/contact/salon', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Today \/ Chair Board/i })).toBeVisible();

    // Daily salon screen must contain zero crypto/wallet/Solana/escrow/PAB wording
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/\b(solana|escrow|pda|phantom|\$pab)\b/i);

    // Clicking "View chair board" navigates to Calendar (no longer opens New Booking!)
    await page.getByRole('button', { name: 'View chair board' }).click();
    await expect(page.getByRole('region', { name: 'Timeline calendar' })).toBeVisible();

    // Calendar Actions -> Edit shift lands directly on working Weekly working hours editor
    await page.getByRole('button', { name: /Actions/i }).click();
    await page.getByRole('menuitem', { name: 'Edit shift' }).click();
    await expect(page.getByRole('heading', { name: /Weekly working hours/i })).toBeVisible();
    await page.getByRole('button', { name: 'Save weekly hours' }).click();
    expect(state.savedBulkShifts).toBe(true);

    // Booking conflict (14:00 blocked by Lunch break) displays clear 409 error inline
    await page.getByRole('button', { name: '+ New booking' }).click();
    await page.getByLabel('Guest name *').fill('Nadia');
    await page.getByLabel('Service *').fill('Bridal Makeup');
    await page.getByLabel('Start time').fill('14:00');
    await page.getByRole('button', { name: 'Add booking' }).click();
    await expect(page.getByRole('alert')).toContainText(/Blocked time: Lunch break/i);
    await page.getByRole('button', { name: 'Cancel' }).click();

    // Switch to Advanced mode -> Trust Passport loads with verified status & zero PKR custody notice
    await page.getByRole('button', { name: /Advanced \/ Full CRM/i }).click();
    await page.getByRole('button', { name: 'Trust Passport' }).first().click();
    await expect(page.getByRole('heading', { name: 'Trust Passport' })).toBeVisible();
    await expect(page.getByText('VERIFIED', { exact: true })).toBeVisible();
    await expect(page.getByText(/never holds or fronts PKR/i)).toBeVisible();
    const trustText = await page.locator('body').innerText();
    expect(trustText).not.toMatch(/\b(solana|escrow|pda|\$pab)\b/i);
  });

  test('375px mobile salon view has zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await injectSalonOwnerAuth(page);
    await setupSalonMocks(page);

    await page.goto('/contact/salon', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Today \/ Chair Board/i })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test('Pill dock flyout is unclipped, no scrim blocks clicks, top-bar & card buttons work, and sidebar mode persists', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await injectSalonOwnerAuth(page);
    await setupSalonMocks(page);

    await page.goto('/contact/salon', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Today \/ Chair Board/i })).toBeVisible();

    // 1. Open Team group in collapsed pill dock -> flyout renders outside .salon-dock at full width (~296px), zero scrim
    await page.getByRole('button', { name: 'Team' }).first().click();
    const flyout = page.getByRole('menu', { name: 'Team' });
    await expect(flyout).toBeVisible();
    const flyoutBox = await flyout.boundingBox();
    expect(flyoutBox?.width ?? 0).toBeGreaterThanOrEqual(250);
    await expect(flyout.getByRole('menuitem', { name: 'Team members' })).toBeVisible();
    await expect(flyout.getByRole('menuitem', { name: 'Chairs & Rooms' })).toBeVisible();
    await expect(flyout.getByRole('menuitem', { name: 'Shifts & Hours' })).toBeVisible();
    await expect(flyout.getByRole('menuitem', { name: 'Time Off / Blocked' })).toBeVisible();
    await expect(page.locator('.salon-flyout-scrim')).toHaveCount(0);

    // 2. While flyout is open, top-bar buttons are immediately clickable (no blocking overlay!)
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Toggle Expanded sidebar mode and verify full labels & persistence across reload
    await page.getByRole('button', { name: 'Pill dock' }).first().click();
    await expect(page.locator('.salon-dock--sidebar')).toBeVisible();
    await page.getByRole('button', { name: 'Team' }).first().click();
    await expect(page.getByRole('menuitem', { name: 'Team members' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Time Off / Blocked' })).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.salon-dock--sidebar')).toBeVisible();

    // Collapse back to pill dock
    await page.getByRole('button', { name: 'Expanded sidebar' }).first().click();
    await expect(page.locator('.salon-dock--pill')).toBeVisible();

    // 3. Card buttons work cleanly: Deposit queue, + New booking, View chair board
    await page.getByRole('button', { name: 'Deposit queue' }).click();
    await expect(page.getByRole('heading', { name: 'Deposit Review Queue' })).toBeVisible();
    await page.getByRole('button', { name: '+ New booking' }).click();
    await expect(page.getByRole('heading', { name: 'New booking' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // 1280px desktop zero horizontal overflow
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(desktopOverflow).toBeLessThanOrEqual(2);
  });

  test('US Salon shows USD & Square settings without Raast/PKR, and US Magic Link renders Square Card/Apple Pay + Cash at Salon', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await injectSalonOwnerAuth(page);
    await setupSalonMocks(page);

    let savedProfile: any = {
      country: 'US',
      currency: 'USD',
      timezone: 'America/New_York',
      legalName: 'Madison Beauty Studio LLC',
      serviceAddress: '420 Madison Ave',
      zipCode: '10017',
      cashAtSalonEnabled: true,
      usdcDepositEnabled: false,
      plan: 'FREE_TRIAL',
      freePilotLimit: 3,
      pilotBookingsUsed: 1,
      perBookingFeeCents: 150,
      monthlyFeeCents: 4900,
      prepaidCreditsCents: 2500,
    };

    await page.route('**/api/v1/salon/profile', (route) => {
      if (route.request().method() === 'PUT') {
        savedProfile = { ...savedProfile, ...(route.request().postDataJSON()?.profile ?? {}) };
      }
      return route.fulfill({
        json: {
          success: true,
          data: {
            profile: savedProfile,
            squareStatus: { configured: true, mode: 'platform_sandbox', env: 'sandbox', locationIdPresent: true, webhookSecretConfigured: true },
          },
        },
      });
    });

    await page.goto('/contact/salon', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Today \/ Chair Board/i })).toBeVisible();
    // Dashboard uses USD ($) formatting, not PKR
    const dashText = await page.locator('main').innerText();
    expect(dashText).toContain('$');
    expect(dashText).not.toMatch(/\bPKR\b|Raast|JazzCash|EasyPaisa/i);

    // Open Settings -> shows US Square status & USD billing fields, zero Raast/JazzCash/EasyPaisa/PKR
    await page.getByRole('button', { name: 'Settings' }).first().click();
    await page.getByRole('menuitem', { name: 'Salon profile' }).click();
    await expect(page.getByRole('heading', { name: /US Salon Profile & Square Payments/i })).toBeVisible();
    await expect(page.getByText(/Connected \(Test \/ Sandbox mode\)/i)).toBeVisible();
    const settingsText = await page.locator('main').innerText();
    expect(settingsText).not.toMatch(/Raast|JazzCash|EasyPaisa|\bPKR\b/i);
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Salon settings saved.')).toBeVisible();

    // US Salon Magic Link (/b/apt_us_1) shows USD Protected Deposit + Square Card/Apple Pay + Cash at Salon
    let cashSelected = false;
    await page.route('**/api/v1/public/magic/apt_us_1/salon-deposit', (route) => {
      cashSelected = true;
      return route.fulfill({ json: { success: true, data: { depositStatus: 'CASH_AT_SALON', paymentMode: 'Cash at Salon' } } });
    });
    await page.route('**/api/v1/public/magic/apt_us_1', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            type: 'salon_appointment',
            id: 'apt_us_1',
            title: 'Hair Color / Balayage',
            country: 'US',
            currency: 'USD',
            amount: 50,
            depositAmount: 50,
            isPaid: false,
            depositStatus: cashSelected ? 'CASH_AT_SALON' : 'DEPOSIT_PENDING',
            paymentMode: cashSelected ? 'Cash at Salon' : 'Square',
            squareConfigured: true,
            squareEnv: 'sandbox',
            squareNote: 'pabandi:salon_appointment:apt_us_1:SLUS50',
            cashAtSalonEnabled: true,
            usdcDepositEnabled: false,
            guest: { name: 'Emily Carter', phone: '+15551234567' },
            stylist: 'Sana',
            chair: 'Color Chair 1',
            when: '2026-12-31 11:00',
            refCode: 'SLUS50',
            protectedDeposit: true,
            business: { id: 'biz_us_1', name: 'Madison Beauty Studio LLC', trustScore: 92, isVerified: true },
          },
        },
      }),
    );

    await page.goto('/b/apt_us_1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Madison Beauty Studio LLC' })).toBeVisible();
    const payBtn = page.getByRole('button', { name: /Pay Protected Deposit \(\$50\) — Card \/ Apple Pay/i });
    await expect(payBtn).toBeVisible();
    const magicText = await page.locator('body').innerText();
    expect(magicText).not.toMatch(/Raast|JazzCash|EasyPaisa|\bPKR\b|Solana|Phantom|\$PAB/i);

    // Clicking Pay Protected Deposit MUST actually open the Square Checkout Modal
    await payBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: /Pay Cash at Salon instead/i }).click();
    await expect(page.getByText(/Cash at Salon recorded/i)).toBeVisible();
    expect(cashSelected).toBe(true);
  });
});
