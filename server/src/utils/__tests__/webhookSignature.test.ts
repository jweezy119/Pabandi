import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  SIGNATURE_TOLERANCE_SECONDS,
  signOutboundWebhook,
  verifyIngestSignature,
} from '../webhookSignature';

const SECRET = 'test-ingest_secret';
const BODY = '{"businessId":"biz_1","customerId":"client_1","channel":"EMAIL","body":"hello"}';

function sign(body: string, timestamp: number | string, secret = SECRET) {
  return {
    timestamp: String(timestamp),
    signature: crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex'),
  };
}

describe('verifyIngestSignature', () => {
  it('accepts a valid timestamped signature within the 5-minute window', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000);
    const { signature } = sign(BODY, timestamp);

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: true });
  });

  it('accepts a signature at the outer edge of the 5-minute window', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000) - SIGNATURE_TOLERANCE_SECONDS;
    const { signature } = sign(BODY, timestamp);

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects a timestamp one second outside the 5-minute window', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000) - SIGNATURE_TOLERANCE_SECONDS - 1;
    const { signature } = sign(BODY, timestamp);

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'stale-timestamp' });
  });

  it('rejects a timestamp in the future beyond the window', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000) + SIGNATURE_TOLERANCE_SECONDS + 1;
    const { signature } = sign(BODY, timestamp);

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'stale-timestamp' });
  });

  it('rejects an invalid signature even when the timestamp is fresh', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000);
    const { signature } = sign(BODY, timestamp, 'wrong-secret');

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'invalid-signature' });
  });

  it('rejects a body-only signature when a timestamp is present', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const timestamp = Math.floor(now.getTime() / 1000);
    const signature = crypto
      .createHmac('sha256', SECRET)
      .update(BODY)
      .digest('hex');

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: String(timestamp),
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'invalid-signature' });
  });

  it('still accepts a legacy body-only signature when no timestamp is supplied', () => {
    const signature = crypto
      .createHmac('sha256', SECRET)
      .update(BODY)
      .digest('hex');

    expect(
      verifyIngestSignature({ raw: BODY, signature, secret: SECRET }),
    ).toEqual({ ok: true });
  });

  it('rejects a missing signature', () => {
    expect(
      verifyIngestSignature({ raw: BODY, signature: '', secret: SECRET }),
    ).toEqual({ ok: false, reason: 'missing-signature' });
  });

  it('rejects a malformed timestamp', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const { signature } = sign(BODY, Math.floor(now.getTime() / 1000));

    expect(
      verifyIngestSignature({
        raw: BODY,
        signature,
        timestamp: 'not-a-timestamp',
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'stale-timestamp' });
  });
});

describe('signOutboundWebhook', () => {
  it('signs timestamp.body and returns a Unix-second timestamp', () => {
    const now = new Date('2026-01-01T12:00:00.000Z');
    const { signature, timestamp } = signOutboundWebhook(SECRET, BODY, now);
    const expected = crypto
      .createHmac('sha256', SECRET)
      .update(`${timestamp}.${BODY}`)
      .digest('hex');

    expect(timestamp).toBe(String(Math.floor(now.getTime() / 1000)));
    expect(signature).toBe(expected);
    expect(
      verifyIngestSignature({ raw: BODY, signature, timestamp, secret: SECRET, now }),
    ).toEqual({ ok: true });
  });
});