import crypto from 'crypto';

/** Pabandi accepts timestamps within this window of the server clock. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export type SignatureResult =
  | { ok: true }
  | { ok: false; reason: 'missing-signature' | 'stale-timestamp' | 'invalid-signature' };

function timingSafeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a)) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Parse the header value as Unix seconds; also accept ISO for old clients. */
export function timestampToSeconds(timestamp: string): number | null {
  const trimmed = String(timestamp).trim();
  if (!trimmed) return null;
  if (/^\d{1,12}$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? seconds : null;
  }
  const iso = Date.parse(trimmed);
  return Number.isFinite(iso) ? Math.floor(iso / 1000) : null;
}

/**
 * HMAC-SHA256 over `timestamp.rawBody`.
 *
 * When a timestamp is present it is required and is the only accepted input,
 * so a timestamped request cannot fall back to a body-only signature. Without
 * a timestamp, body-only verification remains for legacy subscribers.
 */
export function verifyIngestSignature(input: {
  raw: Buffer | string;
  signature: string;
  timestamp?: string;
  secret: string;
  now?: Date;
}): SignatureResult {
  const signature = String(input.signature || '').trim();
  if (!signature) return { ok: false, reason: 'missing-signature' };

  const timestamp = input.timestamp ? String(input.timestamp).trim() : '';
  const rawBody = Buffer.isBuffer(input.raw) ? input.raw.toString('utf8') : String(input.raw);
  const candidate = timestamp
    ? (() => {
        const seconds = timestampToSeconds(timestamp);
        if (seconds === null) return null;
        const age = Math.abs(Math.floor((input.now ?? new Date()).getTime() / 1000) - seconds);
        if (age > SIGNATURE_TOLERANCE_SECONDS) return null;
        return `${timestamp}.${rawBody}`;
      })()
    : rawBody;

  if (candidate === null) return { ok: false, reason: 'stale-timestamp' };

  const expected = crypto.createHmac('sha256', input.secret).update(candidate).digest('hex');
  return timingSafeEqualHex(signature, expected)
    ? { ok: true }
    : { ok: false, reason: 'invalid-signature' };
}

/** Sign an outbound webhook body exactly the way ingest verifies it. */
export function signOutboundWebhook(secret: string, body: string, now: Date = new Date()) {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${body}`)
    .digest('hex');
  return { signature, timestamp };
}