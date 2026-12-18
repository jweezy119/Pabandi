#!/usr/bin/env bash
# Manual Cloudflare Pages deploy, same artifact as the deploy-pages workflow.
# Required env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
set -euo pipefail

: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?Set CLOUDFLARE_ACCOUNT_ID}"

cd "$(dirname "$0")/.."
cd client
npm ci --legacy-peer-deps
BUILD_SHA="${BUILD_SHA:-$(git rev-parse --short HEAD)}" npm run build
cd ..
npx --yes wrangler@3 pages deploy client/dist --project-name=pabandi --branch=main
