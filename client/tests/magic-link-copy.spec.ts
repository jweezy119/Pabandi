import { test, expect } from '@playwright/test';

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
  obdExplanation: 'Catalyst efficiency is below the expected range. This can reduce fuel economy and should be checked before the next emissions test.',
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
    items: [
      { description: 'Front brake pads & rotors', partCost: 120, laborHours: 1.5, laborRate: 130, total: 315 },
    ],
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
  vehicle: {
    id: 'vehicle_1',
    vin: '1HGCV1F30MA000001',
    year: 2021,
    make: 'Honda',
    model: 'Accord',
    licensePlate: 'IL-8842X',
  },
  business: {
    id: 'biz_1',
    name: 'Precision Auto Care',
    trustScore: 92,
    fairPriceScore: 90,
    communicationScore: 95,
    isVerified: true,
    verificationStatus: 'VERIFIED',
  },
  client: { id: 'client_1', name: 'Marcus Bell', email: 'marcus@example.com', phone: '+13125550199' },
  whatsappShareText: 'Track your repair',
  whatsappShareUrl: 'https://wa.me/13125550199',
};

async function mockMagic(page: import('@playwright/test').Page, finalPaid = false) {
  await page.route('**/api/v1/public/magic/repair_1', async (route) => {
    return route.fulfill({ json: { success: true, data: { ...MAGIC, finalPaid } } });
  });
}

test.describe('Customer repair tracker', () => {
  test('shows a six-step tracker and protected-deposit copy', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await mockMagic(page);
    await page.goto('/b/repair_1');

    await expect(page.getByRole('heading', { name: 'Precision Auto Care' })).toBeVisible();
    for (const label of ['Checked In', 'Inspecting', 'Needs Approval', 'In Progress', 'Ready', 'Completed']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('Protected Deposit').first()).toBeVisible();
    await expect(page.getByText(/escrow|solana|wallet/i)).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('keeps the six-step tracker inside 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockMagic(page);
    await page.goto('/b/repair_1');

    await expect(page.getByText('Completed')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});