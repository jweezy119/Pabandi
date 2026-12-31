import { describe, it, expect } from 'vitest';
import {
  normalizePhoneToE164,
  buildWaMeUrl,
  buildWaShareUrl,
  encodeWaText,
  interpolateWaTemplate,
  appendWaAttribution,
} from './whatsapp';

describe('Central WhatsApp Utility (Level 0)', () => {
  it('normalizes US and Pakistan phone formats to E.164 and rejects invalid numbers', () => {
    expect(normalizePhoneToE164('(555) 234-5678', 'US')).toEqual({
      ok: true,
      e164: '+15552345678',
      digits: '15552345678',
    });
    expect(normalizePhoneToE164('+1 312-555-0199', 'US')).toEqual({
      ok: true,
      e164: '+13125550199',
      digits: '13125550199',
    });
    expect(normalizePhoneToE164('0300-1234567', 'PK')).toEqual({
      ok: true,
      e164: '+923001234567',
      digits: '923001234567',
    });
    expect(normalizePhoneToE164('+92 321 7654321', 'PK')).toEqual({
      ok: true,
      e164: '+923217654321',
      digits: '923217654321',
    });
    expect(normalizePhoneToE164('abc-invalid').ok).toBe(false);
    expect(normalizePhoneToE164('123').ok).toBe(false);
  });

  it('builds wa.me URLs with digits only and avoids double-encoding', () => {
    const url = buildWaMeUrl('0300-1234567', 'Hi Ayesha! Ref SL123', 'PK');
    expect(url).toBe('https://wa.me/923001234567?text=Hi%20Ayesha!%20Ref%20SL123');
    expect(url).not.toContain('+');
    expect(encodeWaText('Hi%20Ayesha%20Ref%20SL123')).toBe('Hi%20Ayesha%20Ref%20SL123');
    expect(buildWaShareUrl('Check slot')).toBe('https://wa.me/?text=Check%20slot');
  });

  it('interpolates templates, appends ?src=wa attribution, and strips accidental PII', () => {
    const msg = interpolateWaTemplate(
      'Hi {guestName}, your {service} at {salonName} ({stylist}) on {dateTime}. Deposit {currency} {depositAmount}. Ref {refCode}. Link: {magicLink}. Contact test@example.com or 4111111111111111',
      {
        guestName: 'Ayesha',
        salonName: 'Glow Studio',
        service: 'Haircut',
        stylist: 'Sana',
        dateTime: '2026-12-31 12:00',
        currency: 'USD',
        depositAmount: 25,
        refCode: 'SL999',
        magicLink: 'https://pabandi.com/b/appt_1',
      },
    );
    expect(msg).toContain('https://pabandi.com/b/appt_1?src=wa');
    expect(msg).toContain('Ref SL999');
    expect(msg).not.toContain('test@example.com');
    expect(msg).not.toContain('4111111111111111');
    expect(appendWaAttribution('https://pabandi.com/b/appt_1?src=wa')).toBe('https://pabandi.com/b/appt_1?src=wa');
  });
});
