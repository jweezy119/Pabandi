import { mkdirSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

const OUT = 'test-results/screenshots';
mkdirSync(OUT, { recursive: true });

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

async function setupSalon(page: Page) {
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
  await page.route('**/api/v1/salon/objects', (route) => route.fulfill({ json: { success: true, data: { objects: SUITE_OBJECTS } } }));
  await page.route('**/api/v1/salon/calendar*', (route) =>
    route.fulfill({ json: { success: true, data: { date: '2026-12-27', appointments: [APPOINTMENT], stylists: [], canManage: true, role: 'BUSINESS_OWNER' } } }),
  );
  await page.route('**/api/v1/salon/bridal', (route) => route.fulfill({ json: { success: true, data: { deals: [] } } }));
  await page.route('**/api/v1/salon/waitlist', (route) => route.fulfill({ json: { success: true, data: { entries: [] } } }));
  await page.route('**/api/v1/salon/dashboard', (route) => route.fulfill({ json: { success: true, data: DASHBOARD } }));
  await page.route('**/api/v1/salon/profile', (route) => route.fulfill({ json: { success: true, data: { profile: PROFILE } } }));
  await page.route('**/api/v1/salon/services', (route) => route.fulfill({ json: { success: true, data: { services: [] } } }));
}

test('salon home desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await setupSalon(page);
  await page.goto('/contact/salon');
  await expect(page.getByRole('heading', { name: 'Today / Chair Board' })).toBeVisible();
  await expect(page.getByText('Ayesha').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await page.screenshot({ path: `${OUT}/salon-home.png`, fullPage: true });
});

test('public salon hero light mode at phone and desktop widths', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/salon');
    await expect(page.getByRole('heading', { name: /Protected Deposits for Busy Salons/ })).toBeVisible();
    await expect(page.getByText(/Chair schedule, WhatsApp booking links/)).toBeVisible();
    await expect(page.getByRole('link', { name: /Get started free/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /See how it works/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    if (width === 1280) {
      const metrics = await page.locator('.salon-hero').evaluate((root) => {
        const read = (selector: string) => {
          const el = root.querySelector(selector) as HTMLElement;
          const style = getComputedStyle(el);
          return { height: el.getBoundingClientRect().height, lineHeight: parseFloat(style.lineHeight) };
        };
        return { h1: read('.salon-hero h1'), sub: read('.salon-hero-sub') };
      });
      expect(metrics.h1.height).toBeLessThanOrEqual(metrics.h1.lineHeight + 1);
      expect(metrics.sub.height).toBeLessThanOrEqual(metrics.sub.lineHeight + 1);
    }
    await page.screenshot({ path: `${OUT}/public-salon-hero-${width}.png`, fullPage: false });
  }
});

test('public salon dark mode toggle keeps layout within bounds', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/salon');
  await page.getByRole('button', { name: /Switch to dark mode/ }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${OUT}/public-salon-hero-dark.png`, fullPage: false });
});

test('new booking sheet mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupSalon(page);
  await page.goto('/contact/salon');
  await expect(page.getByRole('button', { name: '+ New Booking' }).first()).toBeVisible();
  await page.getByRole('button', { name: '+ New Booking' }).first().click();
  await expect(page.getByRole('heading', { name: 'New booking' })).toBeVisible();
  await page.screenshot({ path: `${OUT}/new-booking.png`, fullPage: false });
});

test('client magic link mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await expect(page.getByRole('heading', { name: /I’ve paid/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await page.screenshot({ path: `${OUT}/magic-link.png`, fullPage: true });
});

test('salon owner login desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/contact/salon/login');
  await expect(page.getByText('Salon owner sign-in')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await page.screenshot({ path: `${OUT}/login.png`, fullPage: true });
});