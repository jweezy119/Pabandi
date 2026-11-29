#!/usr/bin/env bash
# Spin up a disposable Postgres, migrate it, and run the integration suites.
# The suites themselves refuse databases whose name lacks "test"/"integration".
set -euo pipefail

cd "$(dirname "$0")/.."

export DATABASE_URL="${DATABASE_URL:-postgresql://pabandi:pabandi@127.0.0.1:5433/pabandi_test?schema=public}"
export JWT_SECRET="${JWT_SECRET:-test-jwt-secret-at-least-16-chars}"
export JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-test-refresh-secret-at-least-16-chars}"
export ENCRYPTION_KEY="${ENCRYPTION_KEY:-0000000000000000000000000000000000000000000000000000000000000000}"
export NODE_ENV=test

cleanup() {
  docker compose -f docker-compose.test.yml down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker compose -f docker-compose.test.yml up -d --wait

npx prisma migrate deploy
npx vitest run tests/*.integration.test.ts

echo "Integration suites passed against ${DATABASE_URL%%\?*}"
