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

# Fail before deploying if the shell references an asset that is not in dist.
missing=0
while read -r asset; do
  [ -n "$asset" ] || continue
  if [ ! -f "client/dist/$asset" ]; then
    echo "Missing asset referenced by index.html: $asset"
    missing=1
  fi
done < <(grep -oE 'assets/[^"]+\.(js|css)' client/dist/index.html | sort -u)
if [ "$missing" -ne 0 ]; then
  echo "Refusing to deploy: index.html references missing assets."
  exit 1
fi

cd ..
npx --yes wrangler@3 pages deploy client/dist --project-name=pabandi --branch=main
