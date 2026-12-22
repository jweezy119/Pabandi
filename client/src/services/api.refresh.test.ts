import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * The 401 path, end to end.
 *
 * The access token is short-lived, so a 401 is a routine event, not a
 * statement that the account is signed out. Before this, the response
 * interceptor was a no-op with a comment saying so — every 401 fell through
 * to whichever page made the call, and the app-level consequence of an expired
 * token was a bounce to the login page.
 *
 * This drives a real HTTP server: the first call is refused with a 401, the
 * refresh endpoint issues a new token, and the original request is replayed.
 * What is asserted is that the caller never sees the 401 and that the replayed
 * request carries the new token.
 */

const { apiClient } = await import('./api');
const { useAuthStore } = await import('../store/authStore');
const { logoutUser } = await import('../lib/authActions');

let server: http.Server;
let baseUrl: string;
let refreshDelay = 0;
let refreshStatus = 200;
let logoutCalls: Array<{ refreshToken?: string }> = [];
let logoutFails = false;
const authHeaders: string[] = [];
let refreshCalls = 0;

beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    // jsdom runs XHR under CORS, and the test document's origin is not this
    // server — so the preflight has to be answered or every call fails with a
    // network error that says nothing about the code under test.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const auth = String(req.headers.authorization || '');
    if (req.url?.includes('/auth/logout')) {
      const body = await new Promise<string>((resolve) => {
        let data = '';
        req.on('data', (chunk) => (data += chunk));
        req.on('end', () => resolve(data));
      });
      logoutCalls.push(JSON.parse(body || '{}'));
      res.writeHead(logoutFails ? 500 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: !logoutFails }));
      return;
    }
    if (req.url?.includes('/auth/refresh')) {
      refreshCalls += 1;
      // Test hook: hold the refresh open so a test can log out mid-flight.
      if (refreshDelay) await new Promise((r) => setTimeout(r, refreshDelay));
      res.writeHead(refreshStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, data: { token: 'FRESH-ACCESS-TOKEN' } }));
      return;
    }
    authHeaders.push(auth);
    // First attempt with the stale token is refused; anything after is fine.
    if (auth === 'Bearer stale-token') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, message: 'jwt expired' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data: { ok: true } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  apiClient.defaults.baseURL = baseUrl;

  useAuthStore.setState({
    token: 'stale-token',
    refreshToken: 'good-refresh-token',
    isAuthenticated: true,
    user: { id: 'u1', email: 't@example.com', role: 'BUSINESS_OWNER' },
  });
});

afterAll(() => {
  server.close();
});

describe('apiClient 401 handling', () => {
  it('refreshes the access token and replays the request', async () => {
    const response = await apiClient.get('/protected/thing');

    expect(response.status).toBe(200);
    expect(response.data).toEqual({ success: true, data: { ok: true } });
    expect(refreshCalls).toBe(1);
    // The replayed request went out with the token the refresh returned, not
    // the stale one that was refused.
    expect(authHeaders).toContain('Bearer FRESH-ACCESS-TOKEN');
    expect(useAuthStore.getState().token).toBe('FRESH-ACCESS-TOKEN');
  });

  it('clears the local session when the refresh token is rejected', async () => {
    useAuthStore.setState({
      token: 'stale-token',
      refreshToken: 'dead-refresh-token',
      isAuthenticated: true,
      user: { id: 'u1', email: 't@example.com', role: 'BUSINESS_OWNER' },
    });

    refreshStatus = 401;
    await expect(apiClient.get('/protected/thing')).rejects.toBeTruthy();
    refreshStatus = 200;

    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().refreshToken).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('does not restore the session when logout races a refresh', async () => {
    useAuthStore.setState({
      token: 'stale-token',
      refreshToken: 'good-refresh-token',
      isAuthenticated: true,
      user: { id: 'u1', email: 't@example.com', role: 'BUSINESS_OWNER', firstName: 'T', lastName: 'User' },
    });

    // Let the request 401 and the refresh start, then sign out while the
    // refresh is still in flight. The refreshed token must be discarded.
    refreshDelay = 250;
    const pending = apiClient.get('/protected/thing');
    await new Promise((r) => setTimeout(r, 80));
    useAuthStore.getState().logout();
    refreshDelay = 0;

    await expect(pending).rejects.toBeTruthy();
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('revokes the refresh token server-side when the user logs out', async () => {
    logoutCalls = [];
    useAuthStore.setState({
      token: 'any-token',
      refreshToken: 'rt-123',
      isAuthenticated: true,
      user: { id: 'u1', email: 't@example.com', role: 'BUSINESS_OWNER' },
    });

    await logoutUser();

    expect(logoutCalls).toEqual([{ refreshToken: 'rt-123' }]);
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().refreshToken).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('still clears locally when the revoke call fails', async () => {
    logoutCalls = [];
    logoutFails = true;
    useAuthStore.setState({
      token: 'any-token',
      refreshToken: 'rt-456',
      isAuthenticated: true,
      user: { id: 'u1', email: 't@example.com', role: 'BUSINESS_OWNER' },
    });

    await logoutUser();

    expect(logoutCalls).toEqual([{ refreshToken: 'rt-456' }]);
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    logoutFails = false;
  });

  it('surfaces a 401 when there is no refresh token to trade', async () => {
    // First test left the store holding the refreshed token, so put it back
    // into the state under test: a stale access token and nothing to trade.
    const before = refreshCalls;
    useAuthStore.setState({ token: 'stale-token', refreshToken: null });
    await expect(apiClient.get('/protected/thing')).rejects.toBeTruthy();
    // No refresh token to trade, so no refresh request is made — a 401 with
    // nothing to refresh surfaces to the caller rather than looping.
    expect(refreshCalls).toBe(before);
  });
});
