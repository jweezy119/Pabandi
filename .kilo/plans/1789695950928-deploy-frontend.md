# Deployment Plan — SUPERSEDED

This plan described the old Firebase Hosting / Render setup and is no longer accurate.
Current deployment state and the runbook: **[COCREATE_DEPLOY.md](../../COCREATE_DEPLOY.md)**.

| Layer | Provider | URL / target |
|-------|----------|-------------|
| Frontend SPA | Cloudflare Pages (project `pabandi`) | `https://pabandi.com` → CNAME `pabandi.pages.dev` |
| Backend API | Fly.io (`pabandi.fly.dev`) | `https://api.pabandi.com/api/v1` → CNAME `pabandi.fly.dev` |
| Database | Postgres via `DATABASE_URL` / `DIRECT_URL` secrets | — |
| Source of truth | GitHub | `origin/main` |

## How deploys work now

1. **Frontend**: push to `main` with changes under `client/` → `.github/workflows/deploy-pages.yml`
   builds `client/dist`, asserts the emitted assets, publishes to Cloudflare Pages, then smokes `/` and `/contact`.
   Manual: Actions → deploy-pages → Run workflow (optional smoke URL).
2. **API**: push to `main` with changes under `server/` → `.github/workflows/deploy-fly.yml`
   deploys to Fly.io; the release command runs `prisma migrate deploy` before the new version starts.
3. **Verify**: frontend `https://pabandi.com/` (hard refresh), API `https://api.pabandi.com/health`.

## Notes

- There is no `deploy.sh` and no Firebase Hosting deploy (no `firebase.json`, no GCP key). The `firebase` npm package in the client is App Check only.
- The SPA is not deployed to Render or Fly; those targets are API-only.
- Database migrations are additive SQL under `server/prisma/migrations/` and apply automatically on each Fly release. Use `manual-migrate.yml` for ad-hoc runs.