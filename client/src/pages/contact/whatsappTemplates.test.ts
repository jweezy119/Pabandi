import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMPLATES,
  WA_ALLOWED_VARIABLES,
  WA_TEMPLATE_KEYS,
  buildWaTemplateVariables,
  getWaTemplates,
  renderWaTemplate,
  validateWaTemplate,
} from './whatsappTemplates';

describe('WhatsApp template helpers', () => {
  it('seeds all five template types in both languages and preserves stored edits', () => {
    const seeded = getWaTemplates(null);
    expect(seeded).toHaveLength(WA_TEMPLATE_KEYS.length * 2);
    for (const key of WA_TEMPLATE_KEYS) {
      expect(seeded.filter((item) => item.key === key)).toHaveLength(2);
      expect(seeded.find((item) => item.key === key && item.locale === 'en')?.body.length).toBeGreaterThan(0);
      expect(seeded.find((item) => item.key === key && item.locale === 'ur')?.body.length).toBeGreaterThan(0);
    }

    const stored = [
      {
        key: 'booking_confirmation',
        locale: 'en' as const,
        name: 'Custom booking note',
        body: 'Hi {{guestName}}, see you at {{dateTime}}.',
        enabled: false,
        updatedAt: '2026-12-27T00:00:00.000Z',
      },
    ];
    const merged = getWaTemplates({ whatsappTemplates: stored });
    expect(merged.find((item) => item.key === 'booking_confirmation' && item.locale === 'en')).toMatchObject({
      name: 'Custom booking note',
      body: 'Hi {{guestName}}, see you at {{dateTime}}.',
      enabled: false,
      updatedAt: '2026-12-27T00:00:00.000Z',
    });
    expect(merged.find((item) => item.key === 'booking_confirmation' && item.locale === 'ur')?.body).toBe(
      DEFAULT_TEMPLATES.find((item) => item.key === 'booking_confirmation' && item.locale === 'ur')?.body,
    );
  });

  it('accepts every default template', () => {
    for (const template of DEFAULT_TEMPLATES) {
      expect(validateWaTemplate(template), `${template.key}:${template.locale}`).toEqual([]);
    }
  });

  it('validates bodies, allowed variables, length, and obvious card/secret data', () => {
    const valid = DEFAULT_TEMPLATES.find((item) => item.key === 'booking_confirmation' && item.locale === 'en')!;
    expect(validateWaTemplate(valid)).toEqual([]);

    expect(validateWaTemplate({ body: '' })).toContain('Message body is required.');
    expect(validateWaTemplate({ body: 'Hi {{guestName}} {{unknownVariable}}' })[0]).toContain('Unknown variable(s)');
    expect(validateWaTemplate({ body: 'x'.repeat(1001) })[0]).toContain('limit is 1000');
    expect(validateWaTemplate({ body: 'Card number 4111111111111111 please' }).length).toBeGreaterThan(0);
    expect(validateWaTemplate({ body: 'My OTP is 123456' }).length).toBeGreaterThan(0);
  });

  it('renders all supported variables and flags unresolved ones', () => {
    const rendered = renderWaTemplate(
      { body: 'Hi {{guestName}}, {{service}} at {{salonName}} on {{dateTime}}. Deposit {{depositPKR}} ref {{refCode}} {{magicLink}}' },
      {
        guestName: 'Ayesha',
        salonName: 'Glow Beauty Studio',
        service: 'Hair',
        dateTime: 'Mon 15 Dec at 10:30 AM',
        depositPKR: 'PKR 5,000',
        refCode: 'SL123',
        magicLink: 'https://pabandi.com/b/appt_1',
      },
    );
    expect(rendered.unknown).toEqual([]);
    expect(rendered.text).toBe(
      'Hi Ayesha, Hair at Glow Beauty Studio on Mon 15 Dec at 10:30 AM. Deposit PKR 5,000 ref SL123 https://pabandi.com/b/appt_1',
    );

    const unknown = renderWaTemplate({ body: 'Hi {{guestName}} and {{typo}}' }, {
      guestName: 'Ayesha',
      salonName: 'Glow',
      service: 'Hair',
      dateTime: 'now',
      depositPKR: 'PKR 0',
      refCode: '—',
      magicLink: 'https://pabandi.com/b/appt_1',
    });
    expect(unknown.unknown).toEqual(['typo']);
    expect(unknown.text).toContain('{{typo}}');
  });

  it('builds variables from the appointment and merchant account title', () => {
    const variables = buildWaTemplateVariables(
      {
        id: 'appt_1',
        start_at: '2026-12-27',
        start_time: '10:00',
        depositAmount: 5000,
        refCode: 'SL123',
        data: { guest_name: 'Ayesha', service: 'Hair' },
      },
      { merchantDeposit: { accountTitle: 'Glow Beauty Studio' } },
      (id) => `https://pabandi.test/b/${id}`,
    );
    expect(variables).toEqual({
      guestName: 'Ayesha',
      salonName: 'Glow Beauty Studio',
      service: 'Hair',
      dateTime: '2026-12-27 at 10:00',
      depositPKR: 'PKR 5,000',
      refCode: 'SL123',
      magicLink: 'https://pabandi.test/b/appt_1',
    });
    expect(WA_ALLOWED_VARIABLES).toContain('magicLink');
  });
});