#!/usr/bin/env node
/**
 * Fly.io release migration runner.
 * Safely clears any known rolled-back / partially failed idempotent migrations (P3009)
 * before running `prisma migrate deploy` against Neon Postgres.
 */
const { spawnSync } = require('child_process');

const RECOVERABLE_MIGRATIONS = [
  '20261015_client_totals_backfill',
  '20261221_sync_migration_schema',
];

function runPrisma(args) {
  return spawnSync('npx', ['--yes', 'prisma@5.22.0', ...args], {
    encoding: 'utf8',
    env: process.env,
  });
}

for (const name of RECOVERABLE_MIGRATIONS) {
  const res = runPrisma(['migrate', 'resolve', '--rolled-back', name]);
  const out = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  if (res.status === 0) {
    console.log(`[fly-release-migrate] Cleared failed migration state for ${name}`);
  } else if (/not in a failed state|is not in a failed state|P3008|P3017/i.test(out)) {
    console.log(`[fly-release-migrate] ${name}: no failed state to clear`);
  } else {
    console.warn(`[fly-release-migrate] Warning checking ${name}: ${out}`);
  }
}

console.log('[fly-release-migrate] Running prisma migrate deploy...');
const deploy = spawnSync('npx', ['--yes', 'prisma@5.22.0', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
});

process.exit(deploy.status ?? 1);
