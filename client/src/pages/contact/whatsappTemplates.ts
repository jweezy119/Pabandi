export type WaLocale = 'en' | 'ur';

export type WaTemplateKey =
  | 'booking_confirmation'
  | 'day_before'
  | 'deposit_reminder'
  | 'waitlist_opening'
  | 'post_visit_review';

export interface WaTemplate {
  key: WaTemplateKey;
  locale: WaLocale;
  name: string;
  body: string;
  enabled: boolean;
  updatedAt: string;
}

export interface WaTemplateVariables {
  guestName: string;
  salonName: string;
  service: string;
  dateTime: string;
  depositPKR: string;
  refCode: string;
  magicLink: string;
}

export const WA_TEMPLATE_KEYS: WaTemplateKey[] = [
  'booking_confirmation',
  'day_before',
  'deposit_reminder',
  'waitlist_opening',
  'post_visit_review',
];

export const WA_TEMPLATE_LABELS: Record<WaTemplateKey, string> = {
  booking_confirmation: 'Booking confirmation',
  day_before: 'Day-before reminder',
  deposit_reminder: 'Deposit reminder',
  waitlist_opening: 'Waitlist opening',
  post_visit_review: 'Post-visit review',
};

export const WA_LOCALES: WaLocale[] = ['en', 'ur'];

export const WA_ALLOWED_VARIABLES = [
  'guestName',
  'salonName',
  'service',
  'dateTime',
  'depositPKR',
  'refCode',
  'magicLink',
] as const;

export const WA_MAX_BODY_LENGTH = 1000;

const UPDATED_AT = '2026-12-26T00:00:00.000Z';

const DEFAULT_BODIES: Record<WaTemplateKey, Record<WaLocale, string>> = {
  booking_confirmation: {
    en: 'Hi {{guestName}}, your {{service}} appointment with {{salonName}} is booked for {{dateTime}}. Protected deposit: {{depositPKR}}. Ref: {{refCode}}. Complete your protected deposit here: {{magicLink}}. Pabandi never holds or fronts PKR; the guest pays the merchant directly. Please do not send card numbers by message.',
    ur: 'Assalam-o-Alaikum {{guestName}}, aap ki {{service}} appointment {{salonName}} ke liye {{dateTime}} ke liye hai. Protected deposit: {{depositPKR}}. Ref: {{refCode}}. Protected deposit yahan complete karein: {{magicLink}}. Pabandi PKR hold ya front nahi karta; guest merchant ko direct pay karta hai. Message mein card number na bhejein.',
  },
  day_before: {
    en: 'Hi {{guestName}}, a quick reminder about your {{service}} appointment with {{salonName}} on {{dateTime}}. Please reply if you need to change it. Ref: {{refCode}}.',
    ur: 'Assalam-o-Alaikum {{guestName}}, aap ka {{service}} appointment {{salonName}} ke saath {{dateTime}} ke liye hai. Agar badalna chahte hain to reply karein. Ref: {{refCode}}.',
  },
  deposit_reminder: {
    en: 'Hi {{guestName}}, your {{depositPKR}} protected deposit for {{service}} on {{dateTime}} is still pending. Complete it here: {{magicLink}}. Ref: {{refCode}}.',
    ur: 'Assalam-o-Alaikum {{guestName}}, aap ka {{depositPKR}} protected deposit {{service}} ke liye {{dateTime}} baaki hai. Yahan complete karein: {{magicLink}}. Ref: {{refCode}}.',
  },
  waitlist_opening: {
    en: 'Hi {{guestName}}, a slot is open for {{service}} with {{salonName}} on {{dateTime}}. Grab it here: {{magicLink}}. Ref: {{refCode}}.',
    ur: 'Assalam-o-Alaikum {{guestName}}, {{service}} ke liye {{salonName}} par {{dateTime}} par ek slot khula hai. Yahan pakain: {{magicLink}}. Ref: {{refCode}}.',
  },
  post_visit_review: {
    en: 'Hi {{guestName}}, thank you for visiting {{salonName}} for {{service}}. How was your experience? Share it here: {{magicLink}}. Ref: {{refCode}}.',
    ur: 'Assalam-o-Alaikum {{guestName}}, {{salonName}} mein {{service}} ke liye aana ke liye shukriya. Aap ka tajurba kaisa raha? Yahan batayein: {{magicLink}}. Ref: {{refCode}}.',
  },
};

const defaultTemplate = (key: WaTemplateKey, locale: WaLocale): WaTemplate => ({
  key,
  locale,
  name: `${WA_TEMPLATE_LABELS[key]} · ${locale === 'en' ? 'English' : 'Roman Urdu'}`,
  body: DEFAULT_BODIES[key][locale],
  enabled: true,
  updatedAt: UPDATED_AT,
});

export const DEFAULT_TEMPLATES: WaTemplate[] = WA_TEMPLATE_KEYS.flatMap((key) =>
  WA_LOCALES.map((locale) => defaultTemplate(key, locale)),
);

export function getWaTemplates(profile: any): WaTemplate[] {
  const stored = Array.isArray(profile?.whatsappTemplates) ? profile.whatsappTemplates : [];
  const byKey = new Map(stored.map((item: any) => [`${item?.key}:${item?.locale}`, item]));
  return WA_TEMPLATE_KEYS.flatMap((key) =>
    WA_LOCALES.map((locale) => {
      const existing = byKey.get(`${key}:${locale}`) as any;
      const fallback = defaultTemplate(key, locale);
      if (!existing) return fallback;
      return {
        key,
        locale,
        name: typeof existing.name === 'string' ? existing.name : fallback.name,
        body: typeof existing.body === 'string' ? existing.body : fallback.body,
        enabled: existing.enabled !== false,
        updatedAt: typeof existing.updatedAt === 'string' ? existing.updatedAt : fallback.updatedAt,
      };
    }),
  );
}

export function validateWaTemplate(template: Pick<WaTemplate, 'body'>): string[] {
  const body = template.body ?? '';
  const errors: string[] = [];
  if (!body.trim()) errors.push('Message body is required.');
  if (body.length > WA_MAX_BODY_LENGTH) {
    errors.push(`Message body is ${body.length} characters; the limit is ${WA_MAX_BODY_LENGTH}.`);
  }
  const placeholders = [...body.matchAll(/\{\{([^{}]+)\}\}/g)].map((match) => match[1]);
  const unknown = [...new Set(placeholders.filter((name) => !(WA_ALLOWED_VARIABLES as readonly string[]).includes(name)))];
  if (unknown.length > 0) {
    errors.push(
      `Unknown variable(s): ${unknown.map((name) => `{{${name}}}`).join(', ')}. Use only: ${WA_ALLOWED_VARIABLES.join(', ')}.`,
    );
  }
  if (/\b(cvv|cvv2|otp|one-time password|password|secret|pin code)\b/i.test(body)) {
    errors.push('Remove obvious secret or payment-card data before saving.');
  }
  if (/(?<!\d)\d{13,19}(?!\d)/.test(body)) {
    errors.push('Remove long digit runs that look like card numbers before saving.');
  }
  return errors;
}

export function renderWaTemplate(
  template: Pick<WaTemplate, 'body'>,
  variables: WaTemplateVariables,
): { text: string; unknown: string[] } {
  const unknown: string[] = [];
  const text = template.body.replace(/\{\{([^{}]+)\}\}/g, (_match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, name)) {
      unknown.push(name);
      return `{{${name}}}`;
    }
    return String((variables as unknown as Record<string, unknown>)[name] ?? '');
  });
  return { text, unknown: [...new Set(unknown)] };
}

export function formatPkr(value: number): string {
  return `PKR ${Number(value || 0).toLocaleString('en-PK')}`;
}

export function buildWaTemplateVariables(
  open: any,
  profile: any,
  magicLink: (id: string) => string = (id) =>
    typeof window !== 'undefined' ? `${window.location.origin}/b/${id}` : `/b/${id}`,
): WaTemplateVariables {
  const data = open?.data ?? {};
  const salonName =
    profile?.businessName ||
    profile?.merchantDeposit?.accountTitle ||
    profile?.pabandiCollection?.accountTitle ||
    'your salon';
  return {
    guestName: data.guest_name || open?.guestName || 'guest',
    salonName,
    service: data.service || open?.service || 'your appointment',
    dateTime: [open?.start_at, open?.start_time].filter(Boolean).join(' at ') || 'the scheduled time',
    depositPKR: formatPkr(Number(open?.depositAmount ?? data.deposit_amount ?? 0)),
    refCode: open?.refCode || data.ref_code || '—',
    magicLink: open?.id ? magicLink(open.id) : '',
  };
}

export const SAMPLE_WA_VARIABLES: WaTemplateVariables = {
  guestName: 'Ayesha Khan',
  salonName: 'Glow Beauty Studio',
  service: 'Haircut & wash',
  dateTime: 'Mon 15 Dec at 10:30 AM',
  depositPKR: 'PKR 5,000',
  refCode: 'SL123',
  magicLink: 'https://pabandi.com/b/appt_1',
};