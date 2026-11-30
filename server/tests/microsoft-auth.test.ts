import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import {
  signState, readState, verifyIdToken, providerIdFor, emailFrom, emailIsTrusted,
} from '../src/routes/microsoftAuth.routes';

/** Local RSA keypair standing in for Microsoft's JWKS. */
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });

function makeIdToken(claims: Record<string, unknown>, kid = 'test-key'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = crypto.sign('sha256', Buffer.from(`${header}.${body}`), privateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

const baseClaims = {
  aud: 'client-id',
  tid: '11111111-2222-3333-4444-555555555555',
  oid: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  email: 'user@company.com',
  name: 'Ada Lovelace',
  nonce: 'the-nonce',
  exp: Math.floor(Date.now() / 1000) + 600,
  iat: Math.floor(Date.now() / 1000) - 10,
  iss: 'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0',
};

beforeEach(() => {
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.MICROSOFT_CLIENT_ID = 'client-id';
  process.env.MICROSOFT_TENANT_ID = '11111111-2222-3333-4444-555555555555';
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ keys: [{ ...jwk, kid: 'test-key', use: 'sig' }] }),
  })));
});

describe('Microsoft Entra sign-in', () => {
  it('signs state and rejects tampering or expiry', () => {
    const state = signState({ origin: 'https://pabandi.com', returnTo: '/contact', role: 'customer', nonce: 'n', verifier: 'v' });
    expect(readState(state)).toMatchObject({ origin: 'https://pabandi.com', returnTo: '/contact', nonce: 'n', verifier: 'v' });
    expect(() => readState(`${state.slice(0, -1)}X`)).toThrow(/signature/);

    const [body] = state.split('.');
    const expired = Buffer.from(JSON.stringify({ nonce: 'n', verifier: 'v', exp: Date.now() - 1 })).toString('base64url');
    const sig = crypto.createHmac('sha256', 'test-jwt-secret').update(expired).digest('base64url');
    expect(() => readState(`${expired}.${sig}`)).toThrow(/Expired/);
    expect(body).toBeTruthy();
  });

  it('verifies a real RS256 id_token signature and binds nonce, audience and tenant', async () => {
    const claims = await verifyIdToken(makeIdToken(baseClaims), 'the-nonce');
    expect(claims.email).toBe('user@company.com');
    await expect(verifyIdToken(makeIdToken(baseClaims), 'wrong-nonce')).rejects.toThrow(/nonce/);
    await expect(verifyIdToken(makeIdToken({ ...baseClaims, aud: 'another-app' }), 'the-nonce')).rejects.toThrow(/audience/);
    await expect(verifyIdToken(makeIdToken({ ...baseClaims, tid: '00000000-0000-0000-0000-000000000000' }), 'the-nonce')).rejects.toThrow(/tenant/);
    await expect(verifyIdToken(makeIdToken({ ...baseClaims, exp: Math.floor(Date.now() / 1000) - 5 }), 'the-nonce')).rejects.toThrow(/expired/);
  });

  it('rejects a forged signature', async () => {
    const { privateKey: attackerKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(baseClaims)).toString('base64url');
    const sig = crypto.sign('sha256', Buffer.from(`${header}.${body}`), attackerKey).toString('base64url');
    await expect(verifyIdToken(`${header}.${body}.${sig}`, 'the-nonce')).rejects.toThrow(/signature/);
  });

  it('uses tenant:object as the stable identity and normalises email', () => {
    expect(providerIdFor(baseClaims as any)).toBe(`${baseClaims.tid}:${baseClaims.oid}`);
    expect(emailFrom(baseClaims as any)).toBe('user@company.com');
    expect(() => emailFrom({ ...baseClaims, email: undefined, preferred_username: undefined } as any))
      .toThrow(/no usable email/);
  });

  it('only auto-links by email when the tenant is pinned or the email is verified', () => {
    expect(emailIsTrusted(baseClaims as any)).toBe(true); // pinned tenant
    process.env.MICROSOFT_TENANT_ID = 'common';
    expect(emailIsTrusted({ ...baseClaims, email_verified: true } as any)).toBe(true);
    expect(emailIsTrusted({ ...baseClaims, email_verified: false } as any)).toBe(false);
  });

  it('advertises config without leaking credentials', async () => {
    const source = (await import('node:fs')).readFileSync(
      new URL('../src/routes/microsoftAuth.routes.ts', import.meta.url), 'utf8',
    );
    const handler = source.slice(
      source.indexOf("router.get('/microsoft/config'"),
      source.indexOf("router.get('/microsoft',"),
    );
    expect(handler).toContain('enabled: configured()');
    expect(handler).not.toMatch(/clientSecret\(|MICROSOFT_CLIENT_SECRET|token/);
  });
});
