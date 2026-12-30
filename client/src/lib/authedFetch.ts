// Shared authenticated fetch for the pages that still use raw fetch instead of the
// axios apiClient. Mirrors the apiClient interceptor: attach Bearer + X-Business-Id,
// and on 401 attempt ONE refresh (deduped across concurrent callers); if the refresh
// fails, clear the session and send the user to login — never an infinite retry loop.
import { getAuthToken } from '../utils/authToken';
import { getStoredActiveBusinessId } from '../config/workspaceTypes';
import { useAuthStore } from '../store/authStore';

let refreshInFlight: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      return await useAuthStore.getState().refreshSession();
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function redirectToLogin(): void {
  if (typeof window === 'undefined') return;
  const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.assign(`/login?return=${returnTo}`);
}

export async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const biz = getStoredActiveBusinessId();
    if (biz && !headers.has('X-Business-Id')) headers.set('X-Business-Id', biz);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return fetch(input, { ...init, headers });
  };

  let res = await send(getAuthToken());

  if (res.status === 401) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      res = await send(getAuthToken());
      if (res.status !== 401) return res;
    }
    // Refresh failed (or the retried call was still unauthorized): the session is dead.
    useAuthStore.getState().clearSession();
    redirectToLogin();
    return new Response(JSON.stringify({ detail: 'Session expired' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return res;
}