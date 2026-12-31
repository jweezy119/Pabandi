export type WaCountry = 'US' | 'PK';

export interface NormalizePhoneResult {
  ok: boolean;
  e164?: string;
  digits?: string;
  error?: string;
}

export function normalizePhoneToE164(
  raw: string | null | undefined,
  defaultCountry: WaCountry = 'PK',
): NormalizePhoneResult {
  const input = String(raw ?? '').trim();
  if (!input) return { ok: false, error: 'Phone number is required.' };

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

  if (!hasPlus && /^03\d{9}$/.test(digits)) {
    const e164Digits = `92${digits.slice(1)}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }
  if (!hasPlus && defaultCountry === 'PK' && /^3\d{9}$/.test(digits)) {
    const e164Digits = `92${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }
  if (/^923\d{9}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }
  if (!hasPlus && defaultCountry === 'US' && /^[2-9]\d{9}$/.test(digits)) {
    const e164Digits = `1${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }
  if (/^1[2-9]\d{9}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }
  if (!hasPlus && /^[2-9]\d{9}$/.test(digits)) {
    const e164Digits = `1${digits}`;
    return { ok: true, e164: `+${e164Digits}`, digits: e164Digits };
  }
  if (hasPlus && /^[1-9]\d{7,14}$/.test(digits)) {
    return { ok: true, e164: `+${digits}`, digits };
  }

  return { ok: false, error: 'Invalid phone number. Use a valid US (+1) or Pakistan (+92 / 03xx) number.' };
}

export function sanitizeWaMessage(text: string): string {
  return String(text ?? '')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted]')
    .replace(/(?<!\d)\d{13,19}(?!\d)/g, '[redacted]')
    .trim();
}

export function appendWaAttribution(url: string): string {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return '';
  if (/[?&](src=wa|wa=1)\b/i.test(trimmed)) return trimmed;
  return `${trimmed}${trimmed.includes('?') ? '&' : '?'}src=wa`;
}

export function buildWaMeUrl(
  phoneRaw: string | null | undefined,
  text: string,
  defaultCountry: WaCountry = 'PK',
): string {
  const norm = normalizePhoneToE164(phoneRaw, defaultCountry);
  if (!norm.ok || !norm.digits) return '';
  return `https://wa.me/${norm.digits}?text=${encodeURIComponent(sanitizeWaMessage(text))}`;
}

export function buildWaShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(sanitizeWaMessage(text))}`;
}
