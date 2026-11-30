import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { needsOnboarding } from '../utils/accountMode';

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');

describe('activation funnel', () => {
  it('does not force a profile quiz on personal-mode customers', () => {
    expect(needsOnboarding({ preferredMode: 'personal', profileType: null })).toBe(false);
    expect(needsOnboarding({ preferredMode: 'personal' })).toBe(false);
    expect(needsOnboarding({ preferredMode: 'business', profileType: null })).toBe(true);
    expect(needsOnboarding({ preferredMode: 'business', profileType: 'SERVICE_BUSINESS' })).toBe(false);
  });

  it('sends only allowlisted, non-identifying events', () => {
    const source = read('lib/analytics.ts');
    for (const name of ['signup_started', 'account_created', 'first_booking_created', 'deposit_paid', 'booking_error']) {
      expect(source).toContain(name);
    }
    expect(source).toMatch(/EVENTS\.has\(name\)/);
    expect(source).toMatch(/sessionId\(\)/);
    expect(source).not.toMatch(/localStorage\.setItem\('pabandi-user/);
  });

  it('defaults the deposit checkout to a card, not a crypto wallet', () => {
    const source = read('pages/BookingExperience.tsx');
    expect(source).toContain("useState<'square' | 'solana' | 'safepay' | 'bsc'>('square')");
    expect(source).toContain("const checkoutInitialRail: PaymentRail = 'square';");
    expect(source).toMatch(/no wallet needed/i);
  });

  it('never sends a guest to a guarded bookings page', () => {
    const source = read('pages/BookingExperience.tsx');
    expect(source).toMatch(/\{user \? \(/);
    expect(source).toMatch(/Sign in to see bookings/);
  });
});
