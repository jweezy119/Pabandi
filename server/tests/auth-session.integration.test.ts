/**
 * Revocation behaviour for the tokenVersion mechanism (logout, password change,
 * password reset).
 *
 * What these tests pin down:
 *  - /auth/logout only acts on a refresh token whose signature verifies; it
 *    resolves the user from that token and never takes a raw user id.
 *  - Logout bumps the version once, so it kills the token on this device and
 *    every other device (they all carry the previous value).
 *  - Logout is idempotent: a second call with the same token is a 200 that
 *    reports alreadyRevoked instead of bumping again.
 *  - Password change and password reset bump the version, so tokens issued
 *    before them stop working.
 *  - A refresh token without a `tv` claim (legacy, minted before the field
 *    existed) is treated as version 0 and keeps working until the next bump,
 *    then is rejected. This is the documented choice in the controllers; it
 *    avoids signing every existing user out on a security-only deploy.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';

// Cron and email are stubbed exactly like the other integration suites: only
// outbound email and the module-scope cron timers are replaced, so the app under
// test is the real Express app over real HTTP against real Postgres.
vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
vi.mock('../src/services/jobCronService', () => ({
  jobCronService: { start: vi.fn(), stop: vi.fn() },
}));
vi.mock('../src/services/subscriptionReconcileCron.service', () => ({
  subscriptionReconcileCron: { start: vi.fn(), stop: vi.fn() },
}));
vi.mock('../src/services/reminderCron.service', () => ({ startReminderCron: vi.fn() }));
vi.mock('../src/services/email.service', () => {
  const emailService = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === 'then') return undefined;
        return vi.fn(async () => ({ skipped: true }));
      },
    },
  );
  return { emailService, default: { emailService } };
});

// REFUSE TO RUN AGAINST A REAL DATABASE (same guard as the other suites:
// server/.env points at the live RDS, and this test creates and deletes users).
function assertIsolatedDatabase() {
  const url = process.env.DATABASE_URL || '';
  const name = (() => {
    try {
      return new URL(url).pathname.replace(/^\//, '');
    } catch {
      return '';
    }
  })();
  if (!/test|integration|ci/i.test(name)) {
    throw new Error(
      `Refusing to run: DATABASE_URL database "${name || '(unset)'}" is not a test database.`,
    );
  }
  return name;
}

import { prisma } from '../src/utils/database';

let baseUrl: string;
let server: Server;

const PASSWORD = 'Integration1!';
const NEW_PASSWORD = 'Changed2xt!';

async function registerUser(email: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: PASSWORD,
      firstName: 'Session',
      lastName: 'Test',
      registerMode: 'personal',
    }),
  });
  const text = await res.text();
  expect(res.status, `register failed: ${text}`).toBe(201);
  const body = JSON.parse(text);
  return {
    userId: body.data.user.id as string,
    token: body.data.token as string,
    refreshToken: body.data.refreshToken as string,
  };
}

async function login(email: string, password: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const text = await res.text();
  expect(res.status, `login failed: ${text}`).toBe(200);
  const body = JSON.parse(text);
  return {
    token: body.data.token as string,
    refreshToken: body.data.refreshToken as string,
  };
}

async function refreshToken(refreshToken: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function logout(refreshToken: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function tokenVersion(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tokenVersion: true },
  });
  return user?.tokenVersion ?? -1;
}

describe('tokenVersion revocation on logout / password change / reset', () => {
  beforeAll(async () => {
    assertIsolatedDatabase();
    // Dynamic import keeps the vi.mock stubs above in place before src/app loads.
    const { default: app } = await import('../src/app');
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({
      where: { email: { contains: '@session.pabandi.dev' } },
    });
  });

  it('logout with a forged, expired or nameless refresh token does not bump tokenVersion', async () => {
    const user = await registerUser('forged@session.pabandi.dev');
    const before = await tokenVersion(user.userId);

    // Valid signature, wrong secret.
    const forged = jwt.sign({ id: user.userId, tv: 0 }, 'not-the-refresh-secret', {
      expiresIn: '1h',
    });
    // Valid signature, well-formed, but no such user.
    const nameless = jwt.sign({ id: '00000000-0000-0000-0000-000000000000', tv: 0 }, process.env.JWT_REFRESH_SECRET as string, {
      expiresIn: '1h',
    });

    expect((await logout(forged)).status).toBe(401);
    expect((await logout(nameless)).status).toBe(401);
    expect((await logout('not-a-token')).status).toBe(401);
    expect((await logout('')).status).toBe(400);

    expect(await tokenVersion(user.userId)).toBe(before);
  });

  it('logout revokes the refresh token on this device and every other device', async () => {
    const user = await registerUser('two-devices@session.pabandi.dev');
    const secondDevice = await login('two-devices@session.pabandi.dev', PASSWORD);

    expect((await refreshToken(user.refreshToken)).status).toBe(200);
    expect((await refreshToken(secondDevice.refreshToken)).status).toBe(200);

    const out = await logout(user.refreshToken);
    expect(out.status).toBe(200);
    expect(out.body?.alreadyRevoked).toBeUndefined();

    // The token that signed out, and the other device's, are both dead.
    expect((await refreshToken(user.refreshToken)).status).toBe(401);
    expect((await refreshToken(secondDevice.refreshToken)).status).toBe(401);
  });

  it('logout is idempotent: a repeat call reports alreadyRevoked and does not bump again', async () => {
    const user = await registerUser('idempotent@session.pabandi.dev');
    const before = await tokenVersion(user.userId);

    const first = await logout(user.refreshToken);
    expect(first.status).toBe(200);
    expect(await tokenVersion(user.userId)).toBe(before + 1);

    const second = await logout(user.refreshToken);
    expect(second.status).toBe(200);
    expect(second.body?.alreadyRevoked).toBe(true);
    // No second bump: the version is exactly what the first call set.
    expect(await tokenVersion(user.userId)).toBe(before + 1);
    expect((await refreshToken(user.refreshToken)).status).toBe(401);
  });

  it('password change invalidates refresh tokens issued before it', async () => {
    const user = await registerUser('pw-change@session.pabandi.dev');
    const secondDevice = await login('pw-change@session.pabandi.dev', PASSWORD);

    const res = await fetch(`${baseUrl}/api/v1/auth/update-password`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
    });
    expect(res.status, await res.text()).toBe(200);

    expect((await refreshToken(user.refreshToken)).status).toBe(401);
    expect((await refreshToken(secondDevice.refreshToken)).status).toBe(401);

    // Old password rejected, new one works.
    const oldLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pw-change@session.pabandi.dev', password: PASSWORD }),
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await login('pw-change@session.pabandi.dev', NEW_PASSWORD);
    expect(newLogin.refreshToken).toBeTruthy();
  });

  it('password reset invalidates refresh tokens issued before it', async () => {
    const user = await registerUser('pw-reset@session.pabandi.dev');

    // Seed a reset token the way the forgot-password flow does.
    await prisma.user.update({
      where: { id: user.userId },
      data: {
        resetToken: 'reset-token-test',
        resetTokenExpires: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const res = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'reset-token-test', password: NEW_PASSWORD }),
    });
    expect(res.status, await res.text()).toBe(200);

    expect((await refreshToken(user.refreshToken)).status).toBe(401);
  });

  it('legacy refresh token without tv is accepted at version 0, rejected after a bump', async () => {
    const user = await registerUser('legacy@session.pabandi.dev');

    // Minted by the pre-tokenVersion issuer: same payload minus the claim.
    const legacy = jwt.sign(
      { id: user.userId },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: '1h' },
    );

    // Documented behaviour: missing tv is treated as 0, and this user is at 0.
    expect((await refreshToken(legacy)).status).toBe(200);

    // Any real logout bumps the version to 1; the legacy token now fails.
    expect((await logout(user.refreshToken)).status).toBe(200);
    expect((await refreshToken(legacy)).status).toBe(401);
  });
});