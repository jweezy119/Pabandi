import { useEffect } from 'react';
import { getAuthToken } from '../utils/authToken';
import { useBusinessSettings } from './useBusinessSettings';

let syncedSession: { token: string; at: number } | null = null;

export function resetBusinessSettingsSyncCache() {
  syncedSession = null;
}

/**
 * Cross-device pack hydration: fetches `GET /api/v1/settings/config` once per
 * authenticated session using raw `fetch` (so unmocked offline/Playwright runs
 * fail open silently without triggering global axios 401 session clearing).
 */
export function useSyncBusinessSettings() {
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    if (syncedSession && syncedSession.token === token && Date.now() - syncedSession.at < 60_000) {
      return;
    }
    syncedSession = { token, at: Date.now() };

    const rawBase =
      import.meta.env.VITE_API_URL ||
      (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:5000'
        : 'https://api.pabandi.com');
    const apiHost = rawBase.replace(/\/api\/v\d+\/?$/, '');

    let cancelled = false;
    fetch(`${apiHost}/api/v1/settings/config`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled && body) {
          (useBusinessSettings as any).getState?.()?.hydrateFromServer?.(body);
        }
      })
      .catch(() => {
        /* fail-open when offline or unmocked in isolated UI tests */
      });

    return () => {
      cancelled = true;
    };
  }, []);
}
