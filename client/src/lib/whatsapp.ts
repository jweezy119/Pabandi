export type WaCountry = 'US' | 'PK';

export interface NormalizePhoneResult {
  ok: boolean;
  e164?: string;
  digits?: string;
  error?: string;
}

export interface WaMessageVariables {
  guestName?: string;
  salonName?: string;
  service?: string;
  dateTime?: string;
  stylist?: string;
  depositAmount?: string | number;
  depositPKR?: string;
  currency?: string;
  refCode?: string;
  magicLink?: string;
  paymentNote?: string;
}

/**
 * Normalize a phone number to E.164 format supporting US (+1) and Pakistan (+92)
 * as well as international E.164 numbers. Returns clear error messages on invalid input.
 */
export function normalizePhoneToE164(
  raw: string | null | undefined,
  defaultCountry: WaCountry = 'PK',
): NormalizePhoneResult {
  const input = String(raw ?? '').trim();
  if (!input) {
    return { ok: false, error: 'Phone number is required.' };
  }

  // Strip spaces, dashes, parentheses, dots
  const cleaned = input.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(cleaned)) {
    return { ok: false, error: 'Phone number must contain only digits and optional leading +.' };
  }

  let digits = cleaned;
  let hasPlus = false;

  if (digits.startsWith('+')) {
    hasPlus = true;
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    hasPlus = true;
    digits = digits.slice(2);
  }

  // Pakistan local mobile format: 03XXXXXXXXX (11 digits)
  if (!hasPlus && /^03\d{9}$/.test(digits)) {
    const e164Digits = `92${digits.slice(1)}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }

  // Pakistan 10-digit mobile without leading 0 when defaultCountry is PK
  if (!hasPlus && defaultCountry === 'PK' && /^3\d{9}$/.test(digits)) {
    const e164Digits = `92${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }

  // Pakistan with country code: 923XXXXXXXXX (12 digits)
  if (/^923\d{9}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }

  // US 10-digit local format: NXXNXXXXXX
  if (!hasPlus && defaultCountry === 'US' && /^[2-9]\d{9}$/.test(digits)) {
    const e164Digits = `1${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }

  // US 11-digit with leading 1: 1NXXNXXXXXX
  if (/^1[2-9]\d{9}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }

  // If 10 digits without country context and doesn't start with 3, treat as US if valid NANP
  if (!hasPlus && /^[2-9]\d{9}$/.test(digits)) {
    const e164Digits = `1${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }

  // General international E.164 (8-15 digits, no leading 0)
  if (hasPlus && /^[1-9]\d{7,14}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }

  return {
    ok: false,
    error: 'Invalid phone number. Enter a valid US (+1) or Pakistan (+92 / 03xx) number.',
  };
}

/**
 * Strip accidental PII (card numbers, emails, secret labels) from prefilled WhatsApp text.
 */
export function sanitizeWaMessage(text: string): string {
  return String(text ?? '')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted]')
    .replace(/(?<!\d)\d{13,19}(?!\d)/g, '[redacted]')
    .trim();
}

/**
 * Append ?src=wa attribution to a Pabandi Magic Link URL without double-appending.
 */
export function appendWaAttribution(url: string): string {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return '';
  if (/[?&](src=wa|wa=1)\b/i.test(trimmed)) return trimmed;
  return `${trimmed}${trimmed.includes('?') ? '&' : '?'}src=wa`;
}

/**
 * Encode a message once for WhatsApp query string without accidental double-encoding.
 */
export function encodeWaText(text: string): string {
  const sanitized = sanitizeWaMessage(text);
  // Decode once if caller accidentally passed already-URI-encoded text
  let normalized = sanitized;
  try {
    if (/%[0-9A-F]{2}/i.test(sanitized) && decodeURIComponent(sanitized) !== sanitized) {
      // Only unwrap if it looks like an entire encoded message (e.g. contains %20)
      if (/%20/.test(sanitized) && !sanitized.includes(' ')) {
        normalized = decodeURIComponent(sanitized);
      }
    }
  } catch {
    normalized = sanitized;
  }
  return encodeURIComponent(normalized);
}

/**
 * Build https://wa.me/<digits>?text=<URL-encoded> (digits only, no +, dashes, or leading zero).
 * Returns empty string if phone is invalid.
 */
export function buildWaMeUrl(
  phoneRaw: string | null | undefined,
  text: string,
  defaultCountry: WaCountry = 'PK',
): string {
  const norm = normalizePhoneToE164(phoneRaw, defaultCountry);
  if (!norm.ok || !norm.digits) return '';
  return `https://wa.me/${norm.digits}?text=${encodeWaText(text)}`;
}

/**
 * Build https://wa.me/?text=<encoded> for share-without-number.
 */
export function buildWaShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeWaText(text)}`;
}

/**
 * Interpolate both {{var}} and {var} placeholders cleanly.
 */
export function interpolateWaTemplate(template: string, vars: WaMessageVariables): string {
  const map: Record<string, string> = {
    guestName: String(vars.guestName ?? 'Guest'),
    salonName: String(vars.salonName ?? 'our salon'),
    service: String(vars.service ?? 'appointment'),
    dateTime: String(vars.dateTime ?? 'TBD'),
    stylist: String(vars.stylist ?? 'our team'),
    depositAmount: String(vars.depositAmount ?? '0'),
    depositPKR: String(vars.depositPKR ?? vars.depositAmount ?? '0'),
    currency: String(vars.currency ?? 'USD'),
    refCode: String(vars.refCode ?? '—'),
    magicLink: vars.magicLink ? appendWaAttribution(vars.magicLink) : '',
    paymentNote: String(vars.paymentNote ?? 'Protected Deposit'),
  };

  const rendered = String(template ?? '').replace(/\{\{?([a-zA-Z0-9_]+)\}?\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      return map[key];
    }
    return match;
  });

  return sanitizeWaMessage(rendered);
}

/**
 * Open WhatsApp via Web Share API when supported (optional), or wa.me deep link / share URL,
 * with copy-to-clipboard fallback. Never auto-sends via Meta Cloud API.
 */
export async function shareViaWhatsAppOrWebShare(options: {
  title?: string;
  text: string;
  phone?: string | null;
  url?: string;
  defaultCountry?: WaCountry;
  preferWebShare?: boolean;
}): Promise<{ method: 'web_share' | 'wa_link' | 'wa_share' | 'copy'; url?: string }> {
  const { title = 'Pabandi Booking', text, phone, url, defaultCountry = 'PK', preferWebShare = false } = options;
  const cleanText = sanitizeWaMessage(text);

  if (preferWebShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text: cleanText, ...(url ? { url } : {}) });
      return { method: 'web_share', url };
    } catch {
      // User cancelled or unsupported payload; fall through to wa.me
    }
  }

  const directUrl = buildWaMeUrl(phone, cleanText, defaultCountry);
  if (directUrl) {
    if (typeof window !== 'undefined') {
      window.open(directUrl, '_blank', 'noopener,noreferrer');
    }
    return { method: 'wa_link', url: directUrl };
  }

  const shareUrl = buildWaShareUrl(cleanText);
  if (typeof window !== 'undefined') {
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
    return { method: 'wa_share', url: shareUrl };
  }

  try {
    await navigator.clipboard?.writeText(cleanText);
  } catch {
    /* ignore */
  }
  return { method: 'copy' };
}
