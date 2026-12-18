/**
 * Absolute API base for the browser.
 *
 * WHY THIS EXISTS
 * 38 call sites across 18 files fetched a *relative* `/api/v1/...` URL. That
 * only resolves in local dev, where vite.config.ts proxies /api to
 * In production the SPA is served by Cloudflare Pages, whose rewrite is
 * `/* /index.html 200`, so a relative `/api/v1/...` would return the SPA's HTML
 * with a 200. Every response.json() then throws and the caller shows an error
 * or an empty state.
 *
 * Cloudflare Pages can proxy /api, but the app still needs an absolute base for
 * direct MCP/agent integrations and preview URLs; api.pabandi.com is the
 * canonical API host (pabandi.fly.dev is the temporary fallback).
 * Most of the app already built one from VITE_API_URL inline; this centralises
 * it so the next person does not reach for a relative path by default.
 *
 * The `/api/v1` strip matters because .env.example documents
 * VITE_API_URL as `http://localhost:5000/api/v1` — with the suffix — while
 * .env.production has the bare host. Callers append the version themselves, so
 * a configured value that already carries it would produce /api/v1/api/v1.
 */
const RAW_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';

export const API_HOST = RAW_BASE.replace(/\/api\/v\d+\/?$/, '').replace(/\/+$/, '');

/**
 * Build an absolute API URL from a path that already includes the version,
 * e.g. apiUrl('/api/v1/crm/clients').
 */
export function apiUrl(path: string): string {
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  return `${API_HOST}${withLeadingSlash}`;
}
