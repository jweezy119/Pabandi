import { useEffect } from 'react';
import { getAuthToken } from '../utils/authToken';
import { useBusinessSettings } from './useBusinessSettings';
import { buildAuthenticatedHeaders, getClientApiHost } from '../config/workspaceTypes';

let syncedSession: { token: string; at: number } | null = null;

export function resetBusinessSettingsSyncCache() {
  syncedSession = null;
}

/**
 * Cross-device active business & pack hydration:
 * 1. Fetches `GET /api/v1/businesses/mine` to hydrate `activeBusinessId` + active workspace vertical/packs.
 * 2. Falls back to `GET /api/v1/settings/config` for single-business accounts.
 * Uses raw `fetch` so unmocked offline/Playwright runs fail open silently.
 */
export function useSyncBusinessSettings() {
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    if (syncedSession && syncedSession.token === token && Date.now() - syncedSession.at < 60_000) {
      return;
    }
    syncedSession = { token, at: Date.now() };

    const apiHost = getClientApiHost();
    let cancelled = false;

    (async () => {
      try {
        const mineRes = await fetch(`${apiHost}/api/v1/businesses`, {
          headers: buildAuthenticatedHeaders(),
        });
        if (mineRes.ok) {
          const mineBody = await mineRes.json();
          if (
            !cancelled &&
            mineBody &&
            typeof mineBody === 'object' &&
            Array.isArray(mineBody.data) &&
            mineBody.data.length > 0 &&
            mineBody.data[0]?.id &&
            ('isActive' in mineBody.data[0] || typeof mineBody.activeBusinessId === 'string')
          ) {
            const active =
              mineBody.data.find((b: any) => b.isActive || b.id === mineBody.activeBusinessId) ||
              mineBody.data[0];
            if (active?.id) {
              (useBusinessSettings as any).getState?.()?.activateWorkspace?.(active);
              return;
            }
          }
        }
      } catch {
        /* fall through to /settings/config */
      }

      try {
        const cfgRes = await fetch(`${apiHost}/api/v1/settings/config`, {
          headers: buildAuthenticatedHeaders(),
        });
        if (cfgRes.ok) {
          const cfgBody = await cfgRes.json();
          if (!cancelled && cfgBody) {
            (useBusinessSettings as any).getState?.()?.hydrateFromServer?.(cfgBody);
          }
        }
      } catch {
        /* fail-open when offline or unmocked in isolated UI tests */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);
}
