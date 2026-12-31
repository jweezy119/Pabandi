import { test, expect } from '@playwright/test';

test.describe('Phase 0 (Level 0) WhatsApp-Native Experience', () => {
  test('public /salon shows WhatsApp QR & floating button when wa phone present, and clean fallback when absent', async ({ page }) => {
    await page.goto('/salon?wa=03001234567&salon=Glow%20Studio');
    await expect(page.getByTestId('salon-wa-qr-card')).toBeVisible();
    await expect(page.getByTestId('salon-wa-floating')).toBeVisible();
    const ctaHref = await page.getByTestId('salon-wa-cta').getAttribute('href');
    expect(ctaHref).toContain('https://wa.me/923001234567?text=');

    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(ogTitle).toContain('Protected Deposits');

    // Without ?wa=, fallback renders cleanly and floating button is hidden
    await page.goto('/salon');
    await expect(page.getByTestId('salon-wa-fallback')).toBeVisible();
    await expect(page.getByTestId('salon-wa-floating')).toHaveCount(0);

    // 375px mobile no overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test('public Magic Link renders Share on WhatsApp, Message salon on WhatsApp, and PII-free OG tags', async ({ page }) => {
    await page.route('**/api/v1/public/magic/appt_wa_1*', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            type: 'salon_appointment',
            id: 'appt_wa_1',
            title: 'Haircut & Blowdry',
            description: 'Ayesha · Sana',
            amount: 25,
            totalAmount: 65,
            country: 'US',
            currency: 'USD',
            status: 'Deposit Pending',
            isPaid: false,
            depositStatus: 'DEPOSIT_PENDING',
            paymentMode: 'Square',
            depositAmount: 25,
            squareConfigured: true,
            cashAtSalonEnabled: true,
            guest: { name: 'Ayesha', phone: '+13125550199' },
            stylist: 'Sana',
            when: '2026-12-31 12:00',
            refCode: 'SLWA01',
            business: {
              id: 'biz_1',
              name: 'Glow Beauty Studio',
              whatsappPhone: '+1 (312) 555-0100',
              trustScore: 95,
              isVerified: true,
            },
          },
        },
      }),
    );

    await page.goto('/b/appt_wa_1?src=wa');
    await expect(page.getByTestId('magic-share-wa')).toBeVisible();
    await expect(page.getByTestId('magic-message-salon-wa')).toBeVisible();

    const msgSalonHref = await page.getByTestId('magic-message-salon-wa').getAttribute('href');
    expect(msgSalonHref).toContain('https://wa.me/13125550100?text=');
    expect(msgSalonHref).toContain('SLWA01');

    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(ogTitle).toContain('Glow Beauty Studio');
    expect(ogTitle).toContain('Protected Deposit');
    expect(ogTitle).not.toMatch(/Ayesha|wallet|Solana|escrow|\bPAB\b/i);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/Solana|\bPDA\b|\bescrow\b/i);
  });

  test('PWA /share-target renders confirmation form and never auto-sends', async ({ page }) => {
    await page.goto('/share-target?title=Ayesha&text=Looking%20for%20bridal%20makeup');
    await expect(page.getByText('Save shared inquiry or guest note')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save guest note' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });
});
