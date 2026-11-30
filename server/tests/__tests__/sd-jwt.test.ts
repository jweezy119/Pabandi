import { describe, it, expect, beforeEach, vi } from 'vitest';
import { generateKeyPairSync, createHash } from 'crypto';
import jwt from 'jsonwebtoken';

process.env.VC_SIGNING_PRIVATE_KEY = '';
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
process.env.VC_SIGNING_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

vi.mock('../../src/utils/database', () => ({
  prisma: { crmClient: { findFirst: vi.fn() } },
}));
vi.mock('../../src/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { prisma } from '../../src/utils/database';
import {
  mintSdJwtDisclosure, verifySdJwtPresentation, selectDisclosures,
} from '../../src/trust/sdJwt.service';

const CLIENT = 'cli_sd';
const SVC = 'svc_sd';
const PASSPORT = 'passport_sd';

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.crmClient.findFirst as any).mockResolvedValue({
    id: CLIENT, passportId: PASSPORT, reliabilityScore: 84,
  });
});

function mint() {
  return mintSdJwtDisclosure({
    clientId: CLIENT,
    serviceBusinessId: SVC,
    audienceBusinessId: SVC,
    baseUrl: 'https://pabandi.onrender.com',
  });
}

describe('hash-based SD-JWT trust disclosure', () => {
  it('signs salted digests, not the claims themselves', async () => {
    const result = await mint();
    const [token, ...parts] = result.presentation.split('~');
    const payload = jwt.decode(token) as any;

    expect(payload._sd_alg).toBe('sha-256');
    expect(payload._sd).toHaveLength(3);
    expect(payload.pab).toBeUndefined();
    // The score, the band and the claim names exist only in disclosures.
    expect(payload).not.toHaveProperty('reliabilityScore');
    expect(JSON.stringify(payload)).not.toContain('trustBand');
    expect(JSON.stringify(payload)).not.toContain('TOP');
    expect(JSON.stringify(payload)).not.toContain(PASSPORT);
    expect(payload.sub).not.toContain(PASSPORT);
    expect(payload.aud).toBe(SVC);

    for (const disclosure of result.disclosures) {
      const digest = createHash('sha256').update(disclosure).digest('base64url');
      expect(payload._sd).toContain(digest);
    }
    // The trailing separator is part of the format.
    expect(parts[parts.length - 1]).toBe('');
  });

  it('verifies the full presentation and a reduced one with the same outcome', async () => {
    const result = await mint();
    const full = verifySdJwtPresentation(result.presentation, { audienceBusinessId: SVC });
    expect(full).toMatchObject({ valid: true, band: 'TOP', meetsThreshold: undefined });

    const reduced = selectDisclosures(result.presentation, ['trustBand']);
    const limited = verifySdJwtPresentation(reduced, { audienceBusinessId: SVC, threshold: 80 });
    expect(limited).toMatchObject({ valid: true, band: 'TOP', scale: undefined, meetsThreshold: true });
    expect(limited.disclosed.bandLabel).toBeUndefined();
    expect(limited.disclosed.scale).toBeUndefined();
  });

  it('rejects a tampered or foreign disclosure', async () => {
    const result = await mint();
    const [token] = result.presentation.split('~');
    const foreign = Buffer.from(JSON.stringify(['other-salt', 'trustBand', 'EARLY'])).toString('base64url');
    expect(verifySdJwtPresentation(`${token}~${foreign}~`).valid).toBe(false);

    const tampered = Buffer.from(JSON.stringify(['wrong-salt', 'trustBand', 'TOP'])).toString('base64url');
    expect(verifySdJwtPresentation(`${token}~${tampered}~`, { audienceBusinessId: SVC }).valid).toBe(false);

    const dup = result.disclosures[0];
    expect(verifySdJwtPresentation(`${token}~${dup}~${dup}~`, { audienceBusinessId: SVC }).valid).toBe(false);
  });

  it('rejects a forged signature, expired token and wrong audience', async () => {
    const result = await mint();
    const [token] = result.presentation.split('~');
    const presentation = `${token}~${result.disclosures[0]}~`;

    const { privateKey: attackerKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const forged = jwt.sign({ aud: SVC, _sd_alg: 'sha-256', _sd: [] }, attackerKey.export({ type: 'pkcs8', format: 'pem' }).toString(), {
      algorithm: 'ES256', expiresIn: 3600,
    });
    expect(verifySdJwtPresentation(`${forged}~`).valid).toBe(false);

    expect(verifySdJwtPresentation(presentation, { audienceBusinessId: 'another-business' })).toMatchObject({
      valid: false, reason: 'This proof was issued for a different business.',
    });

    const [header, body] = token.split('.');
    const expiredBody = Buffer.from(JSON.stringify({ ...(jwt.decode(token) as any), exp: Math.floor(Date.now() / 1000) - 1 })).toString('base64url');
    const expiredSig = jwt.sign({}, privateKey, { algorithm: 'ES256' }).split('.')[2];
    // Use a properly signed expired token rather than reusing a signature, so
    // the check is about expiry and not about the signature.
    const expired = jwt.sign({ ...(jwt.decode(token) as any), exp: Math.floor(Date.now() / 1000) - 1 },
      privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), { algorithm: 'ES256', noTimestamp: true });
    expect(header && body && expiredSig).toBeTruthy();
    expect(verifySdJwtPresentation(`${expired}~${result.disclosures[0]}~`).reason).toMatch(/expired/);
  });

  it('refuses to disclose a reserved or invented claim', async () => {
    const result = await mint();
    const [token] = result.presentation.split('~');
    const invented = Buffer.from(JSON.stringify(['salt', 'reliabilityScore', 99])).toString('base64url');
    expect(verifySdJwtPresentation(`${token}~${invented}~`).valid).toBe(false);
  });

  it('derives the band from the canonical DB score and is idempotent per day', async () => {
    const first = await mint();
    const second = await mint();
    expect(first.jti).toBe(second.jti);
    expect(first.band.id).toBe('TOP');

    (prisma.crmClient.findFirst as any).mockResolvedValueOnce({
      id: CLIENT, passportId: PASSPORT, reliabilityScore: 12,
    });
    const low = await mint();
    expect(low.band.id).toBe('EARLY');
    expect(low.jti).not.toBe(first.jti);
  });

  it('requires a disclosed band to be useful as a trust proof', async () => {
    const result = await mint();
    const reduced = selectDisclosures(result.presentation, ['scale']);
    expect(verifySdJwtPresentation(reduced, { audienceBusinessId: SVC })).toMatchObject({
      valid: false, reason: 'No valid trust band was disclosed.',
    });
  });
});
