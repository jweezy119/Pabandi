# Production cutover: Cloudflare Pages + Fly.io + Neon

## DNS (Cloudflare DNS)

| Type | Name | Target | Proxy |
|---|---|---|---|
| CNAME | `@` (pabandi.com) | `pabandi.pages.dev` | DNS only until TLS is confirmed, then proxied if desired |
| CNAME | `www` | `pabandi.pages.dev` | DNS only until TLS is confirmed, then proxied if desired |
| CNAME | `api` | `pabandi.fly.dev` | DNS only initially; enable proxy only after TLS is confirmed |

Cloudflare flattens an apex CNAME. If the zone is not on Cloudflare, use your
provider's ALIAS/ANAME equivalent for the apex, or a CNAME for `www` only and a
redirect/apex setup. Add `pabandi.com` and `www.pabandi.com` as custom domains
on the Cloudflare Pages project `pabandi`; add `api.pabandi.com` as a CNAME to
`pabandi.fly.dev` (Fly already terminates TLS on its own hostname).

## Cloudflare Pages project `pabandi`

- Production branch: `main`
- Build command: `npm run build` (working directory: `client`)
- Build output: `dist`
- Environment: `VITE_API_URL=https://api.pabandi.com`,
  `VITE_MCP_URL=https://api.pabandi.com/mcp`
  (`client/.env.production` also carries the public Privy app id and treasury
  address; do not put secrets in it)
- Custom domains: `pabandi.com`, `www.pabandi.com`

Required GitHub secrets for `.github/workflows/deploy-pages.yml`:
`CLOUDFLARE_API_TOKEN` (Pages: Edit) and `CLOUDFLARE_ACCOUNT_ID`. The workflow
is manual-only until those exist. Do not add `GCP_SA_KEY` and do not re-enable
Firebase Hosting.

## Neon schema drift runbook

The production database has no `_prisma_migrations` history. The drift is exactly
the latest additive migration: six `Business` columns and the `AgentMandate`
table. It is idempotent (`IF NOT EXISTS`), so apply it, then baseline the
history.

```bash
# 1. Back up first (custom-format, compressed).
pg_dump "$DIRECT_URL" -Fc -f backup_$(date -u +%Y%m%dT%H%M%SZ).dump

# 2. Apply the additive-only migration. Review the SQL first; it contains only
# ALTER TABLE ... ADD COLUMN and CREATE TABLE/INDEX statements.
psql "$DIRECT_URL" -f server/prisma/migrations/20261216_verified_supply_and_mandates/migration.sql

# 3. Baseline the full migration history so `prisma migrate deploy` is a no-op
# and does not try to reapply older migrations.
for m in $(ls server/prisma/migrations | grep -E '^[0-9]{8}_' | sort); do
  npx prisma migrate resolve --applied "$m"
done

# 4. Verify: the Fly /health payload must report schema.ok = true and no
# missing columns / absent tables.
curl -s https://pabandi.fly.dev/health | jq '.schema'
```

`DIRECT_URL` in this workspace points at the local throwaway Postgres
(`172.17.0.4/pabandi_test`), not Neon, so the runbook must be executed with the
Neon direct URL. Do not run it against the local test database as if it were
production. The migration is additive-only; no reset or destructive migration.

After baselining, the Fly release command runs `prisma migrate deploy` on the
next deploy. If the history is not baselined, that deploy fails closed rather
than applying an unbaselined history.

## Manual actions still required

1. Cloudflare: DNS records above, Pages project settings/custom domains, and
   add `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` repo secrets.
2. Neon: run the backup/apply/baseline block with the direct URL, then check
   `/health`.
3. GitHub: confirm `FLY_API_TOKEN` is present (it is); no `GCP_SA_KEY`.
4. Fly: deploy the API after the schema baseline if the release command should
   run against the new history.
