# Render environment & encryption checklist

## 1. Generate secrets (run locally)

```bash
# 32-byte key, exactly 64 hex characters — required by utils/encryption.ts
openssl rand -hex 32

# JWT / session secrets (any long random string)
openssl rand -base64 48
openssl rand -base64 48
openssl rand -base64 48
```

`ENCRYPTION_KEY` must be **64 hex characters**. A normal password or base64 string will crash the API at boot.

## 2. API service (`pabandi`) env vars

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Supabase connection string, set manually (`sync: false`). |
| `JWT_SECRET` | yes | ≥16 chars. Used for token signing and as session fallback. |
| `JWT_REFRESH_SECRET` | yes | Separate refresh-token secret. |
| `SESSION_SECRET` | recommended | Distinct 32+ char value; if absent, `JWT_SECRET` is used. |
| `COOKIE_SESSION_SECRET` | optional | Legacy; no longer used after cookie-session removal. |
| `ENCRYPTION_KEY` | yes | 64 hex chars. Encrypts mail/CalDAV credentials and wallet secrets. |
| `TELEGRAM_BOT_SECRET` or `TELEGRAM_WEBHOOK_SECRET` | yes | Telegram webhook verification. |
| `BTCPAY_WEBHOOK_SECRET` | if used | Unsigned BTCPay events are rejected. |
| `PAYLIO_WEBHOOK_SECRET` | if used | Unsigned PayLio events are rejected. |
| `RAAST_WEBHOOK_SECRET` | if used | Required for Raast webhook verification. |
| `OFFRAMP_WEBHOOK_SECRET` | if used | Mock EMI webhook is disabled in production without it. |
| `CHANNEL_INGEST_SECRET` | for inbound email/calendar | HMAC secret for `POST /api/v1/channels/ingest`. Blueprint generates one. |
| `ENABLE_CHANNEL_SYNC` | set `false` | The worker performs periodic sync, not the API. |
| `REDIS_URL` | recommended | Enables Redis-backed sessions and durable email queue. |
| `RESEND_API_KEY`, `EMAIL_FROM` | for outbound mail | `EMAIL_FROM` must be a verified sender domain. |
| AI provider keys | optional | `OPENAI_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `POLLINATIONS_ENABLED`. |
| `PTP_SIGNING_SECRET` | optional | Needed only for PTP attestations; absence no longer blocks boot. |
| `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_OAUTH_REDIRECT_URI` | optional | Entra ID sign-in. The login button is hidden unless the app is configured. Uses PKCE + signed state; verifies the `id_token` against Microsoft's JWKS. |
| `CLOUDFLARE_AI_SEARCH_MCP_URL` / `CLOUDFLARE_SEARCH_ENDPOINT` | optional | Cloudflare Search for Agents. When set, `/.well-known/search`, `pabandi_search` and `/api/v1/agents/search` proxy to the indexed Cloudflare instance. Without them a local index over llms.txt + openapi.yaml answers. HTTPS only; hosts must be `*.cloudflare.com` or `pabandi.com` unless `CLOUDFLARE_SEARCH_ALLOW_ANY_HOST=true`. |

Render blueprint entries marked `generateValue: true` are only applied when the blueprint is synced. If this service is managed manually in the dashboard, copy the generated values there yourself.

## 3. Worker service (`pabandi-worker`) env vars

| Variable | Required | Notes |
|---|---|---|
| `REDIS_URL` | yes | Worker exits non-zero without it. |
| `DATABASE_URL` | yes | Same database as the API. |
| `ENCRYPTION_KEY` | yes | **Same 64-hex value as the API.** Different values make saved credentials undecryptable. |
| `ENABLE_CHANNEL_SYNC` | set `true` | Runs IMAP/CalDAV sync every 5 minutes. |
| `RESEND_API_KEY`, `EMAIL_FROM` | for queued email | |

## 4. Mailbox & calendar credentials (UI, not env)

Go to **Contact OS → Email & Calendar**:

- **Mailbox:** email address, IMAP host/port, username, password/app password, optional SMTP host/port/user/password.
- **Calendar:** CalDAV URL, username, password/app password.

These are encrypted with `ENCRYPTION_KEY` and never returned by the API.

**Google is optional and off by default.** The settings page only shows Google connect when `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` are configured. If you cannot or do not want to use Google, ignore those variables entirely:

- Use any IMAP/CalDAV provider with an app password in the forms above.
- Or push inbound email/meetings to `POST /api/v1/channels/ingest` with HMAC-SHA256 over the raw body using `CHANNEL_INGEST_SECRET`, sent as `x-pabandi-signature`. The webhook only needs `businessId`, `customerId` (or `clientId`), `channel` (`EMAIL` or `CALENDAR`) and `body`.

If you do want Google later, set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` and `GOOGLE_OAUTH_REDIRECT_URI` on the API service (plus the ID/secret on the worker for token refresh), and register the callback URL in Google Cloud.

**Microsoft Entra sign-in is independent of Google and Privy.** Register an app in Entra with the redirect URI `https://pabandi.onrender.com/api/v1/auth/social/microsoft/callback`, then set `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` on the API service (all `sync: false` in Render). The login button appears only when `GET /api/v1/auth/social/microsoft/config` reports `enabled: true`. The flow uses PKCE and a signed state, verifies the `id_token` against Microsoft's JWKS, and refuses to auto-link by email unless the tenant is pinned or `email_verified` is asserted.

Use **Sync now** to test immediately, then watch logs for `[ChannelSync]`.

## 5. Verify escrow instructions before an escrow release

The server no longer uses Anchor; it builds escrow instructions directly. Check that the code still matches the checked-in IDL (and optionally probe the deployed program):

```bash
cd server
npm run verify:escrow            # offline discriminator/account/signer check
npm run verify:escrow -- --live  # also checks the program exists on SOLANA_RPC_URL
```

A non-zero exit means the IDL and `src/services/solana_escrow.service.ts` have drifted — do not release escrow changes until it is green.

The contract was validated locally with a Solana test validator (deployed program, discriminators and account metas all matched). Devnet still needs the program deployed and the deployer funded:

```bash
solana-test-validator --reset --ledger /tmp/solana-ledger --rpc-port 8899
cd contracts/solana/pabandi_escrow && anchor build && anchor deploy --provider.cluster http://127.0.0.1:8899
cd ../../server && SOLANA_RPC_URL=http://127.0.0.1:8899 npm run verify:escrow -- --live
```

## 6. Verify after deploy

```bash
curl -s https://pabandi.onrender.com/health | jq '{status, commitSha, schema}'
curl -s https://pabandi.onrender.com/api/v1/openapi.json | head -c 200
```

Expected: `status: "ok"`, `schema.ok: true`, and a JSON OpenAPI document. If `schema.ok` is false, the boot-time `shipped-migrations.sql` did not apply the new tables — check the deploy log for `[table-bootstrap]`.
