import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import { ptpEngine, PTP_ES256_KEY_ID, PTP_LEGACY_KEY_ID } from '../src/protocol/ptp.spec';

/**
 * PTP attestations must be verifiable by a third party that holds only the
 * published public key. These tests assert the property rather than the
 * implementation: a valid attestation verifies, a tampered one does not, and
 * the legacy HMAC path still verifies what it already issued.
 */

const { privateKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const originalVcKey = process.env.VC_SIGNING_PRIVATE_KEY;
const originalPtpSecret = process.env.PTP_SIGNING_SECRET;

beforeAll(() => {
  // Raw PEM: process.env has no dotenv parser to strip JSON quotes.
  process.env.VC_SIGNING_PRIVATE_KEY = privateKey.trim();
  delete process.env.PTP_SIGNING_SECRET;
});

afterAll(() => {
  if (originalVcKey === undefined) delete process.env.VC_SIGNING_PRIVATE_KEY;
  else process.env.VC_SIGNING_PRIVATE_KEY = originalVcKey;
  if (originalPtpSecret === undefined) delete process.env.PTP_SIGNING_SECRET;
  else process.env.PTP_SIGNING_SECRET = originalPtpSecret;
});

const velocity = { direction: 'STEADY' as const, momentum: 0.5, confidence: 0.8 };

describe('PTP attestations (ES256)', () => {
  it('issues an attestation signed with the asymmetric key id', () => {
    const attestation = ptpEngine.issueAttestation('entity-1', 'INDIVIDUAL', 90, velocity);
    expect(attestation.publicKeyId).toBe(PTP_ES256_KEY_ID);
    // HMAC-SHA512 is 128 hex chars; an ECDSA DER signature in base64url is not hex.
    expect(attestation.signature).not.toMatch(/^[0-9a-f]{128}$/);
  });

  it('verifies a genuine attestation', () => {
    const attestation = ptpEngine.issueAttestation('entity-1', 'INDIVIDUAL', 90, velocity);
    expect(ptpEngine.verifyAttestation(attestation).valid).toBe(true);
  });

  it('rejects a tampered attestation', () => {
    const attestation = ptpEngine.issueAttestation('entity-1', 'INDIVIDUAL', 90, velocity);
    // 90 maps to band A already; use E so the payload actually changes.
    attestation.assessment.riskBand = 'E';
    const result = ptpEngine.verifyAttestation(attestation);
    expect(result.valid).toBe(false);
    expect(result.signatureValid).toBe(false);
  });

  it('rejects a tampered agent capability', () => {
    const passport = ptpEngine.issueAgentPassport({
      agentId: 'agent-1',
      ownerUserId: 'user-1',
      capabilities: ['act:book'],
      trustScore: 80,
      velocity,
    });
    expect(ptpEngine.verifyAgentPassport(passport).valid).toBe(true);
    passport.capabilities.push('act:transfer:under:100USD');
    expect(ptpEngine.verifyAgentPassport(passport).valid).toBe(false);
  });

  it('matches capabilities by prefix', () => {
    const passport = ptpEngine.issueAgentPassport({
      agentId: 'agent-2',
      ownerUserId: 'user-1',
      capabilities: ['act:transfer'],
      trustScore: 80,
      velocity,
    });
    expect(ptpEngine.verifyAgentPassport(passport, 'act:transfer:under:100USD').valid).toBe(true);
    expect(ptpEngine.verifyAgentPassport(passport, 'act:delete').valid).toBe(false);
  });
});

describe('PTP attestations (legacy HMAC)', () => {
  it('still verifies attestations issued under the symmetric key', async () => {
    delete process.env.VC_SIGNING_PRIVATE_KEY;
    process.env.PTP_SIGNING_SECRET = 'legacy-test-secret';
    vi.resetModules();

    const legacy = await import('../src/protocol/ptp.spec');
    const attestation = legacy.ptpEngine.issueAttestation('entity-legacy', 'INDIVIDUAL', 55, velocity);

    expect(attestation.publicKeyId).toBe(PTP_LEGACY_KEY_ID);
    expect(attestation.signature).toMatch(/^[0-9a-f]{128}$/);
    expect(legacy.ptpEngine.verifyAttestation(attestation).valid).toBe(true);

    attestation.assessment.riskBand = 'A';
    expect(legacy.ptpEngine.verifyAttestation(attestation).valid).toBe(false);
  });
});

describe('PTP with no signing material', () => {
  it('refuses to issue rather than emitting an unsigned attestation', async () => {
    delete process.env.VC_SIGNING_PRIVATE_KEY;
    delete process.env.PTP_SIGNING_SECRET;
    vi.resetModules();

    const unconfigured = await import('../src/protocol/ptp.spec');
    expect(() => unconfigured.ptpEngine.issueAttestation('e', 'INDIVIDUAL', 50, velocity)).toThrow(
      /not configured/,
    );
  });
});
