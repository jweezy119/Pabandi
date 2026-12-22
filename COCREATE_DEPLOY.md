# CoCreate 2026 — Deploy & Runbook

## Live Services
- Frontend: `https://pabandi.com` — Cloudflare Pages (project `pabandi`), served from `client/dist`
- Backend API: `https://api.pabandi.com/api/v1` — Fly.io (`pabandi.fly.dev`)
- Database: production Postgres, credentials in the `DATABASE_URL` / `DIRECT_URL` secrets

## Judge Demo Path
1. Open `/business/2a3b4c5d-1111-2222-3333-444455556666`
2. Use **Claim Listing** → WhatsApp claim flow
3. Use **Pay with Tap** or **Payment Link Card** for hosted checkout
4. Open `/passport/dashboard`

## Deploy Architecture (IMPORTANT)
- `pabandi.com` and `www.pabandi.com` are CNAME'd to `pabandi.pages.dev` — Cloudflare Pages, project `pabandi`. The SPA is built from `client/dist` and published by `.github/workflows/deploy-pages.yml`, which runs on every push to `main` touching `client/**` (manual dispatch also available, optional smoke URL).
- `api.pabandi.com` is CNAME'd to `pabandi.fly.dev` — Fly.io. `.github/workflows/deploy-fly.yml` deploys on pushes touching `server/**`; the Fly release command runs `prisma migrate deploy` before the new version starts.
- Firebase Hosting is not used: there is no `firebase.json`, no Firebase workflow, and no GCP key. The `firebase` npm package in the client is App Check only (it sends an `X-Firebase-AppCheck` header), not hosting.
- There is no `deploy.sh`. Deploys are push-triggered or manual workflow dispatches.

## Deploying
- Frontend: push to `main` with changes under `client/`, or run Actions → deploy-pages → Run workflow (optionally with a smoke URL). The workflow builds, asserts the emitted assets exist, publishes to Pages, then smokes `/` and `/contact` expecting 200.
- API: push to `main` with changes under `server/`, or run Actions → Deploy API to Fly.io. Migrations apply as part of the Fly release.
- Local build check: `cd client && npm ci && npm run build`.

## CI/CD
- `ci.yml` — server build and tests.
- `verify.yml` — full server suite against Postgres, client build + audit gate, migration check.
- `deploy-fly.yml` — API to Fly.io.
- `deploy-pages.yml` — SPA to Cloudflare Pages.
- `manual-migrate.yml` — ad-hoc Prisma migrations.
- Required secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (Pages), `FLY_API_TOKEN` (Fly), `DATABASE_URL`, `DIRECT_URL` (database).

## Database Migration
- Schema changes are additive SQL under `server/prisma/migrations/` and apply automatically on each Fly release (`prisma migrate deploy`). Do not use `db push` in production.
- Ad-hoc/manual runs: `.github/workflows/manual-migrate.yml`.
- Required secrets: `DATABASE_URL`, `DIRECT_URL`.

## Risk Engine Artifacts
- Backend: `server/src/services/passport-risk.service.ts`
- Routes: `server/src/routes/passport.routes.ts`
- Schema additions: `server/prisma/schema.prisma`
- Migration: `marketing/add_passport_risk_signals.sql`
- Frontend dashboard: `client/src/pages/PassportDashboardPage.tsx`
- Developer docs: `client/src/pages/DeveloperPortalPage.tsx`