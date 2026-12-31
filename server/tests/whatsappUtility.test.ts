import { describe, it, expect } from 'vitest';
import {
  normalizePhoneToE164,
  buildWaMeUrl,
  buildWaShareUrl,
  sanitizeWaMessage,
  appendWaAttribution,
} from '../src/utils/whatsapp';

describe('Server WhatsApp Utility (Level 0)', () => {
  it('normalizes US and PK phone numbers and builds wa.me URLs', () => {
    expect(normalizePhoneToE164('03001234567', 'PK').e164).toBe('+923001234567');
    expect(normalizePhoneToE164('(312) 555-0199', 'US').e164).toBe('+13125550199');
    expect(normalizePhoneToE164('not-a-phone').ok).toBe(false);
    expect(buildWaMeUrl('+1 (312) 555-0199', 'Ref SL123', 'US')).toBe(
      'https://wa.me/13125550199?text=Ref%20SL123',
    );
    expect(buildWaShareUrl('Hello')).toBe('https://wa.me/?text=Hello');
  });

  it('redacts emails and card-like digits and appends ?src=wa', () => {
    const clean = sanitizeWaMessage('Hi guest@mail.com card 4242424242424242 Ref SL1');
    expect(clean).not.toContain('guest@mail.com');
    expect(clean).not.toContain('4242424242424242');
    expect(clean).toContain('Ref SL1');
    expect(appendWaAttribution('https://pabandi.com/b/abc')).toBe('https://pabandi.com/b/abc?src=wa');
  });
});
