# Aliyun RDS → Neon Postgres + Fly.io + Cloudflare Pages Cutover Runbook

> **Target Stack:**
> - **Frontend SPA (`pabandi.com`):** Cloudflare Pages ($0/mo, unlimited bandwidth)
> - **Backend API (`api.pabandi.com`):** Fly.io `iad` (Ashburn, VA — 1 GB RAM `shared-cpu-1x`, `auto_stop_machines = "suspend"`, ~$5.70/mo)
> - **Database:** Neon Postgres Free Tier (`aws-us-east-1` Virginia, <5ms to Fly `iad`, $0/mo)
> - **Storage / Redis / RPC / Email / AI / Auth:** Cloudflare R2 + Upstash Redis + Helius + Resend + Gemini + Privy + Webacy ($0/mo)

---

## Step 1: Provision Neon Postgres (`aws-us-east-1`)
1. Go to [console.neon.tech](https://console.neon.tech) and create a new project:
   - **Name:** `pabandi-prod`
   - **Region:** **AWS US East 1 (N. Virginia)** (`aws-us-east-1`) — matches Fly.io `iad`
   - **Postgres Version:** 16
2. Copy **two** connection strings from the Neon dashboard:
   - `NEON_POOLED_URL` (host contains `-pooler`, e.g. `postgresql://user:pass@ep-xxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require`) → used by the live Fly.io API (`DATABASE_URL`).
   - `NEON_DIRECT_URL` (host without `-pooler`, e.g. `postgresql://user:pass@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require`) → used for `pg_restore` and Prisma migrations.

---

## Step 2: Dump Aliyun RDS & Restore into Neon
Export both connection strings in your terminal (do **not** commit them):

```bash
export ALIYUN_DATABASE_URL="postgresql://<user>:<pass>@<aliyun-host>:5432/pabandi"
export NEON_DIRECT_URL="postgresql://<user>:<pass>@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require"
export NEON_POOLED_URL="postgresql://<user>:<pass>@ep-xxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&connection_limit=10&pool_timeout=20"
```

1. **Create a clean custom-format backup from Aliyun RDS:**
   ```bash
   pg_dump "$ALIYUN_DATABASE_URL" \
     --no-owner \
     --no-acl \
     --format=custom \
     --file="pabandi_aliyun_backup_$(date +%Y%m%d_%H%M%S).dump"
   ```
2. **Restore into Neon (direct URL):**
   ```bash
   pg_restore \
     --no-owner \
     --no-acl \
     --clean \
     --if-exists \
     --dbname="$NEON_DIRECT_URL" \
     pabandi_aliyun_backup_*.dump
   ```
3. **Clean up any legacy placeholder tx hashes before applying the new `@unique` migration:**
   ```bash
   psql "$NEON_DIRECT_URL" -c "UPDATE \"OfframpIntent\" SET \"lockedTxHash\" = NULL WHERE \"lockedTxHash\" = 'simulated_anchor_lock';"
   ```
4. **Apply all pending Prisma migrations (including the security audit `@unique` tx hash migration):**
   ```bash
   cd server
   DATABASE_URL="$NEON_DIRECT_URL" npx prisma migrate deploy
   DATABASE_URL="$NEON_DIRECT_URL" npx prisma migrate status
   ```
5. **Sanity-check row counts match between Aliyun and Neon:**
   ```bash
   psql "$ALIYUN_DATABASE_URL" -c "SELECT count(*) AS users FROM \"User\"; SELECT count(*) AS businesses FROM \"Business\"; SELECT count(*) AS bookings FROM \"Booking\";"
   psql "$NEON_DIRECT_URL"     -c "SELECT count(*) AS users FROM \"User\"; SELECT count(*) AS businesses FROM \"Business\"; SELECT count(*) AS bookings FROM \"Booking\";"
   ```

---

## Step 3: Deploy API to Fly.io (`api.pabandi.com`)
1. Install `flyctl` and authenticate:
   ```bash
   fly auth login
   fly apps create pabandi-api
   ```
2. Set production secrets (never commit these):
   ```bash
   fly secrets set -a pabandi-api \
     DATABASE_URL="$NEON_POOLED_URL" \
     JWT_SECRET="<64-char-random>" \
     JWT_REFRESH_SECRET="<64-char-random>" \
     SESSION_SECRET="<64-char-random>" \
     COOKIE_SESSION_SECRET="<64-char-random>" \
     PII_ENCRYPTION_KEY="<64-char-hex>" \
     ENCRYPTION_KEY="<64-char-hex>" \
     PTP_SIGNING_SECRET="<64-char-random>" \
     PRIVY_APP_ID="<your-privy-app-id>" \
     PRIVY_APP_SECRET="<your-privy-app-secret>" \
     SOLANA_RPC_URL="https://mainnet.helius-rpc.com/?api-key=<your-helius-key>" \
     RESEND_API_KEY="<your-resend-key>" \
     EMAIL_FROM="noreply@pabandi.com" \
     GEMINI_API_KEY="<your-gemini-key>" \
     SQUARE_ACCESS_TOKEN="<your-square-token>" \
     SQUARE_WEBHOOK_SECRET="<your-square-webhook-secret>" \
     STRIPE_SECRET_KEY="<your-stripe-key>" \
     STRIPE_WEBHOOK_SECRET="<your-stripe-webhook-secret>" \
     OFFRAMP_WEBHOOK_SECRET="<your-offramp-webhook-secret>" \
     SAFEPAY_WEBHOOK_SECRET="<your-safepay-webhook-secret>" \
     TELEGRAM_BOT_TOKEN="<your-telegram-token>" \
     TELEGRAM_BOT_SECRET="<your-telegram-webhook-secret>" \
     STORAGE_ENDPOINT="https://<cloudflare-account-id>.r2.cloudflarestorage.com" \
     STORAGE_REGION="auto" \
     STORAGE_BUCKET="pabandi-uploads" \
     STORAGE_ACCESS_KEY_ID="<r2-access-key>" \
     STORAGE_SECRET_ACCESS_KEY="<r2-secret-key>" \
     STORAGE_PUBLIC_BASE_URL="https://cdn.pabandi.com" \
     REDIS_URL="<upstash-rediss-url>"
   ```
3. Deploy and attach `api.pabandi.com`:
   ```bash
   fly deploy --remote-only --config fly.toml
   fly certs add api.pabandi.com -a pabandi-api
   ```
4. Add `FLY_API_TOKEN` (from `fly tokens create deploy -x 999999h -a pabandi-api`) and `DATABASE_URL` (`$NEON_DIRECT_URL`) to **GitHub Repository Secrets** so `.github/workflows/deploy-fly.yml` and `.github/workflows/manual-migrate.yml` work automatically.

---

## Step 4: Deploy Frontend SPA to Cloudflare Pages (`pabandi.com`)
1. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**:
   - **Repository:** `Pabandi`
   - **Production branch:** `main`
   - **Root directory:** `client`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
2. Add Custom Domains in Cloudflare Pages: `pabandi.com` and `www.pabandi.com`.
3. In **Cloudflare DNS**, add `CNAME` record for `api` → `pabandi-api.fly.dev` (start DNS-only / gray cloud so Fly issues its Let's Encrypt cert, then optionally enable proxy with Full Strict SSL).

---

## Step 5: Update External Webhooks & OAuth Callbacks
Update callback URLs from `pabandi.onrender.com` → `api.pabandi.com` in:
- **Square Developer Dashboard:** Webhook URL → `https://api.pabandi.com/api/v1/square-checkout/webhook`, OAuth redirect → `https://api.pabandi.com/api/v1/square/callback`
- **Stripe Dashboard:** Webhook URL → `https://api.pabandi.com/api/v1/payments/webhook`
- **Google / GitHub / Microsoft OAuth:** Redirect URIs → `https://api.pabandi.com/api/v1/...`
- **Privy Dashboard:** Allowed Origins → `https://pabandi.com`, `https://www.pabandi.com`
- **Telegram Bot:** Visit `https://api.pabandi.com/api/v1/telegram/set-webhook`

---

## Step 6: Verify & Decommission Legacy Services (After 48h Overlap)
1. Verify `curl -s https://api.pabandi.com/health` returns `200 OK`.
2. Verify `https://pabandi.com` loads with zero CSP/CORS console errors and Privy login works.
3. **After 48 hours:**
   - Remove the temporary `https://pabandi.onrender.com` overlap lines from `server/src/app.ts` and `client/public/_headers`.
   - Delete `pabandi` and `pabandi-worker` in the **Render Dashboard**.
   - Keep your local `pabandi_aliyun_backup_*.dump` archive safe, then **release/delete the Aliyun RDS PostgreSQL instance** (and disable auto-renewal) in the **Alibaba Cloud Console**.

---

## Housekeeping: Neon password rotation and Render/Aliyun shutdown

Do this only after the 48h overlap and only after the pre-shutdown gate below passes. The goal is to rotate the Neon credential cleanly, then remove Render and Aliyun without leaving a stale origin, secret, or DNS record.

### Pre-shutdown gate

- [ ] `curl -s https://api.pabandi.com/health` returns `ok: true`, `schema.ok: true`, and a fresh `startedAt`.
- [ ] Cloudflare Pages production deploy is the intended commit and the new bundle hash is recorded.
- [ ] DNS resolves `api.pabandi.com` to the Fly app and `pabandi.com` / `www.pabandi.com` to Cloudflare Pages; no active record points at Render or Aliyun.
- [ ] All production webhooks, cron jobs, uptime monitors, and smoke tests point to `https://api.pabandi.com` or `https://pabandi.com`, not `https://pabandi.onrender.com`.
- [ ] Final Neon backup is taken and a row-count/spot-check comparison against Aliyun passes for critical tables.
- [ ] 48h overlap is complete and there are no unexplained Render/Aliyun errors in the logs.
- [ ] Team is notified that shutdown will begin.

### A. Neon password rotation

Use the Neon direct endpoint for the DDL and the pooled endpoint for the app. Record the old password in the password manager before rotating; if it is not recorded, create a new role and switch the app to it instead of overwriting an unknown credential.

1. Generate a URL-safe password (hex avoids `@ : / ?` escaping in connection strings):
   ```bash
   NEW_NEON_PASSWORD="$(openssl rand -hex 24)"
   ```
2. Connect directly and rotate the app role (replace `<neon_role>` with the role in `NEON_DIRECT_URL`, e.g. `neondb_owner` or your app role):
   ```bash
   psql "$NEON_DIRECT_URL" <<SQL
   ALTER USER "<neon_role>" WITH PASSWORD '$NEW_NEON_PASSWORD';
   SQL
   ```
3. Rebuild both connection strings with the new password. Keep the same host/database/options; only the password changes:
   ```bash
   export NEON_DIRECT_URL_NEW="postgresql://<neon_role>:***@<direct-host>/<db>?sslmode=require"
   export NEON_POOLED_URL_NEW="postgresql://<neon_role>:***@<pooler-host>/<db>?sslmode=require&connection_limit=10&pool_timeout=20"
   ```
4. Verify both endpoints before touching Fly:
   ```bash
   psql "$NEON_DIRECT_URL_NEW" -c 'select current_user, current_database();'
   psql "$NEON_POOLED_URL_NEW" -c 'select 1;'
   ```
5. Update the API secret and restart/redeploy:
   ```bash
   fly secrets set -a pabandi-api DATABASE_URL="$NEON_POOLED_URL_NEW"
   fly machine restart -a pabandi-api
   ```
6. Update the GitHub secrets used by `manual-migrate.yml` / `deploy-fly.yml` (`DATABASE_URL`, and `DIRECT_URL` if the workflow uses it). Do not put the password in the workflow file or a commit.
7. Verify:
   ```bash
   curl -s https://api.pabandi.com/health | jq '{status, schema}'
   cd server && DATABASE_URL="$NEON_POOLED_URL_NEW" npx prisma migrate status
   ```
   Check Fly logs for DB connection errors and confirm the health response has a fresh `startedAt`.
8. Rollback: if step 5/7 fails, restore the previous password from the password manager and restart; if the old password is unavailable, create a new role, grant the same database privileges, switch `DATABASE_URL`, verify, then drop the old role. After success, remove the old password from shell history/clipboard and rotate any other secret that was exposed.

Notes:
- Neon pooled connections can take a moment to pick up the new password; if the first pooled check fails, retry once after a short wait. Do not loop forever.
- Use the direct endpoint for `ALTER USER`/maintenance where possible; pooled connections are for the app.
- If Neon's console exposes a role-password reset, that is equivalent; the SQL above is auditable and keeps the exact connection string in view.

### B. Render shutdown

1. Confirm no traffic still arrives from Render:
   ```bash
   curl -sS -m 10 -o /dev/null -w '%{http_code}\n' https://pabandi.onrender.com/health || true
   ```
   A timeout/connection failure is expected after the DNS cutover. If it still returns `200`, investigate before deleting the service.
2. Remove the temporary overlap entries, but only after the cutover is stable:
   ```bash
   grep -RIn 'pabandi.onrender.com' server/src/app.ts client/public/_headers
   ```
   Remove the specific temporary `https://pabandi.onrender.com` entries from the CORS allowlist / CSP `connect-src` / `frame-src` lists. Do not remove legitimate `api.pabandi.com`, `pabandi.com`, `pabandi.pages.dev`, or Fly origins.
3. Delete the Render services `pabandi` and `pabandi-worker` in the Render Dashboard. If the repo's `render.yaml` is used only by these services, archive/remove it (or rename it to `render.yaml.archive`) after confirming no other service depends on it. Keep the historical Render environment doc if useful for audit, but mark it superseded by this runbook.
4. Revoke Render credentials: delete the Render API key/service token used by GitHub Actions or local scripts, and remove any Render deploy secrets from GitHub/Fly/local env. Search:
   ```bash
   grep -RIn --exclude-dir=node_modules --exclude-dir=.git -E 'onrender|RENDER_API_KEY|render.yaml' .github server client scripts docs 2>/dev/null
   ```
   Update active configs; keep historical docs clearly marked.
5. Check external integrations that may still point at Render: webhooks, cron/uptime monitors, OAuth callbacks, SMS/WhatsApp/Telegram endpoints, and the smoke-test default. Update them to `api.pabandi.com` / `pabandi.com`.
6. After deletion, re-run the smoke/health checks and confirm the Render dashboard shows no running services or attached disks. Release any Render disks/snapshots only after the retention period if you need them for audit.

### C. Aliyun RDS shutdown

1. Take a final backup after the last write:
   ```bash
   pg_dump "$ALIYUN_DATABASE_URL" --no-owner --no-acl --format=custom \
     --file="pabandi_aliyun_final_$(date +%Y%m%d_%H%M%S).dump"
   ```
   Keep it outside Aliyun and verify it restores/row-counts before deleting anything.
2. Compare Neon and Aliyun for the critical tables (users, businesses, bookings/passport data, and any tenant data the app needs). The runbook's row-count check is a minimum; do a spot-check of the current tenant's records.
3. In the Alibaba Cloud Console, release/delete the Aliyun RDS PostgreSQL instance and disable auto-renewal/cancel the subscription. Keep the final dump and any snapshots for your retention period (for example 30 days) before full deletion. Confirm no recurring charges remain.
4. Remove Aliyun-only credentials from GitHub/Fly/local env and rotate/revoke any AccessKey/secret that was used for the old database or CI. Delete Aliyun snapshots/backups/associated buckets only after the retention window and after confirming nothing else uses them.
5. Update the active config/docs so `ALIYUN_DATABASE_URL` is no longer referenced by any live job. Search:
   ```bash
   grep -RIn --exclude-dir=node_modules --exclude-dir=.git 'ALIYUN_DATABASE_URL' .github server client scripts docs 2>/dev/null
   ```
6. After the retention window, delete the final dump/snapshots if policy allows, and record the decommission date and evidence location.

### Shutdown order

1. Neon password rotation + Fly/GitHub secret update + health check.
2. Remove Render overlap entries.
3. Delete Render services/credentials; update external endpoints.
4. Final Aliyun backup + Neon comparison.
5. Release Aliyun RDS; disable auto-renewal; remove Aliyun credentials.
6. Final smoke test, update `docs/infrastructure.md` to the Fly/Neon/Cloudflare stack (or mark the old doc historical), and archive the runbook if needed.
