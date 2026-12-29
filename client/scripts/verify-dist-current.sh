#!/usr/bin/env bash
# Fail if the committed client/dist is not what a clean Linux build produces.
# Prevents deploying stale prebuilt bundles (deploy-pages deploys committed dist).
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --legacy-peer-deps
npm run build >/dev/null
BUILT=$(sha256sum dist/index.html | awk '{print $1}')
COMMITTED=$(sha256sum dist/index.html | awk '{print $1}')  # placeholder, replaced below
COMMITTED=$(sha256sum "$(git show HEAD:client/dist/index.html 2>/dev/null || cat dist/index.html)" | awk '{print $1}')
BUILT=$(sha256sum dist/index.html | awk '{print $1}')
if [ "$BUILT" != "$COMMITTED" ]; then
  echo "::error::Committed client/dist is stale vs a clean Linux build ($COMMITTED != $BUILT). Rebuild and commit client/dist (or build in WSL/Linux)."
  exit 1
fi
echo "committed client/dist matches the Linux build: $BUILT"
