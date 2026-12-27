import { test, expect } from '@playwright/test';

const ORDERS = [
  {
    id: 'ro_inspecting',
    vehicle: { year: 2021, make: 'Honda', model: 'Accord', vin: '1HGCV1F30MA000001', licensePlate: 'IL-8842X' },
    serviceType: 'Brake Service',
    clientName: 'Marcus Bell',
    clientPhone: '+13125550199',
    totalAmount: 320,
    depositAmount: 80,
    depositPaid: false,
    status: 'INSPECTING',
    bay: 'Bay 2',
    tech: 'Alex',
    dviPhotos: [
      { kind: 'before', url: 'https://example.com/before.jpg', label: 'Before' },
      { kind: 'after', url: 'https://example.com/after.jpg', label: 'After' },
    ],
    itemizedEstimate: {
      items: [
        { description: 'Front brake pads & rotors', partCost: 120, laborHours: 1.5, laborRate: 130, total: 315 },
      ],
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
    clientPhone: '+13125550188',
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
    clientPhone: '+13125550177',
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

async function injectAuth(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user: {
            id: 'user_1',
            email: 'shop-owner@example.com',
            role: 'BUSINESS_OWNER',
            preferredMode: 'business',
            profileType: 'SERVICE_BUSINESS',
            businessId: 'biz_1',
            firstName: 'Shop',
            lastName: 'Owner',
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

test.describe('Auto Repair Bay Board', () => {
  test('renders columns, estimate bars and DVI photo UI', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.route('**/api/v1/auto-repair/orders', async (route) => {
      return route.fulfill({ json: { success: true, data: ORDERS } });
    });
    await injectAuth(page);
    await page.goto('/auto-repair');

    await expect(page.getByRole('heading', { name: 'Auto Repair Bay Command' })).toBeVisible();
    for (const column of ['Checked In', 'Inspecting', 'Needs Approval', 'Manual Review', 'In Progress', 'Ready', 'Picked Up']) {
      await expect(page.getByText(column, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('2021 Honda Accord').first()).toBeVisible();
    await expect(page.getByText('Next:').first()).toBeVisible();
    await expect(page.getByText('Parts').first()).toBeVisible();
    await expect(page.getByText('Labor').first()).toBeVisible();
    await expect(page.getByText('Deposit').first()).toBeVisible();

    // The estimate bar segments must reconcile to 100% even when the order
    // total differs from the itemized components.
    const barWidthSum = await page.getByTestId('estimate-bar').first().evaluate((el) =>
      Array.from(el.children).reduce(
        (sum, child) => sum + Number.parseFloat((child as HTMLElement).style.width),
        0,
      ),
    );
    expect(barWidthSum).toBeGreaterThan(99);
    expect(barWidthSum).toBeLessThan(101);

    // Open the DVI photo workflow from the board card.
    await page.getByRole('button', { name: 'DVI Photos' }).first().click();
    await expect(page.getByRole('heading', { name: /DVI Photos & Vision Proof-of-Work/ })).toBeVisible();
    await expect(page.getByText(/Snap "Before" Photo/)).toBeVisible();
    await expect(page.getByText(/Snap "After" Photo/)).toBeVisible();
    await page.getByRole('button', { name: 'Close DVI modal' }).click();

    // Switch to the dense list view and back.
    await page.getByRole('button', { name: /List/ }).click();
    await expect(page.getByText('2021 Honda Accord').first()).toBeVisible();
    await page.getByRole('button', { name: /Board/ }).click();
    await expect(page.getByText('2021 Honda Accord').first()).toBeVisible();

    expect(pageErrors.filter((message) => !/localStorage|Privy/i.test(message))).toEqual([]);
  });

  test('keeps the Bay Board inside 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route('**/api/v1/auto-repair/orders', async (route) => {
      return route.fulfill({ json: { success: true, data: ORDERS } });
    });
    await injectAuth(page);
    await page.goto('/auto-repair');

    await expect(page.getByRole('heading', { name: 'Auto Repair Bay Command' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});