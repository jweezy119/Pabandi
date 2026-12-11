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
