#!/usr/bin/env node
/**
 * Advisory allowlist gate for the client build.
 *
 * Replaces a bare `npm audit --audit-level=high`. npm has no native allowlist,
 * and a blanket `--audit-level=low` or an ignored exit code would hide a real
 * regression. This script blocks on any high/critical finding that is not
 * explicitly allowlisted below, with a reason, a ticket and an expiry date.
 *
 * ALLOWLIST — 5 high findings, all in the Capacitor toolchain. These are
 * build-time/native helpers (CLI, plist parsing, Xcode project handling); none
 * of them ship in the web bundle. Follow-up PR required to bump @capacitor/cli
 * off 1.x together with native-run, plist, simple-plist and xcode. Tracked as
 * "Capacitor toolchain bump" — do not carry these entries past 2027-03-31.
 *
 * Separately tracked, NOT covered by this gate (server tree): stream-json via
 * jayson, and the @solana/web3.js / @solana/spl-token / @solana/buffer-layout-utils
 * chain. Those are a different dependency set with a different fix path and
 * should be bumped in their own PR rather than folded into a client allowlist.
 */
import { spawnSync } from 'node:child_process';

const TODAY = new Date().toISOString().slice(0, 10);

const ALLOWLIST = [
  {
    package: '@capacitor/cli',
    reason: 'Capacitor 1.x CLI; build-time only, not in the web bundle',
    ticket: 'Follow-up PR: bump @capacitor/cli off 1.x with native-run/plist/simple-plist/xcode',
    expires: '2027-03-31',
  },
  {
    package: 'native-run',
    reason: 'Transitive of @capacitor/cli; native run helper',
    ticket: 'Follow-up PR: bump @capacitor/cli off 1.x with native-run/plist/simple-plist/xcode',
    expires: '2027-03-31',
  },
  {
    package: 'plist',
    reason: 'Transitive of @capacitor/cli (GHSA-rwwr-mcmf-whxp)',
    ticket: 'Follow-up PR: bump @capacitor/cli off 1.x with native-run/plist/simple-plist/xcode',
    expires: '2027-03-31',
  },
  {
    package: 'simple-plist',
    reason: 'Transitive of @capacitor/cli; plist parser',
    ticket: 'Follow-up PR: bump @capacitor/cli off 1.x with native-run/plist/simple-plist/xcode',
    expires: '2027-03-31',
  },
  {
    package: 'xcode',
    reason: 'Transitive of @capacitor/cli; Xcode project helper',
    ticket: 'Follow-up PR: bump @capacitor/cli off 1.x with native-run/plist/simple-plist/xcode',
    expires: '2027-03-31',
  },
];

// On Windows, spawning npm directly fails with EINVAL; going through a shell
// resolves npm.cmd from PATH. GitHub runners are Linux, where the direct form
// is correct and faster.
const useShell = process.platform === 'win32';
const audit = spawnSync('npm', ['audit', '--json'], {
  encoding: 'utf8',
  ...(useShell ? { shell: true } : {}),
});
if (audit.error) {
  console.error(`audit-gate: could not run npm audit: ${audit.error.message}`);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(audit.stdout);
} catch {
  console.error('audit-gate: could not parse npm audit output');
  process.exit(1);
}

const vulnerabilities = data.vulnerabilities ?? {};
const blocking = [];
const allowed = [];

for (const [name, entry] of Object.entries(vulnerabilities)) {
  if (entry.severity !== 'high' && entry.severity !== 'critical') continue;

  const rule = ALLOWLIST.find((item) => item.package === name);
  if (rule && TODAY <= rule.expires) {
    allowed.push({ name, severity: entry.severity, url: entry.url, rule });
  } else {
    blocking.push({ name, severity: entry.severity, url: entry.url, fixAvailable: entry.fixAvailable });
  }
}

const counts = data.metadata?.vulnerabilities ?? {};

console.log('audit-gate: high/critical findings');
if (allowed.length === 0 && blocking.length === 0) {
  console.log('  none');
}
for (const item of allowed) {
  console.log(`  ALLOWED  ${item.name} (${item.severity}) — ${item.rule.reason}`);
  console.log(`           ticket: ${item.rule.ticket}`);
  console.log(`           expires: ${item.rule.expires}`);
  if (item.url) console.log(`           advisory: ${item.url}`);
}
for (const item of blocking) {
  console.log(`  BLOCKED  ${item.name} (${item.severity}) — not allowlisted or allowlist expired`);
  if (item.url) console.log(`           advisory: ${item.url}`);
  console.log(`           fix available: ${JSON.stringify(item.fixAvailable)}`);
}

console.log(
  `\naudit-gate: ${counts.high ?? 0} high / ${counts.critical ?? 0} critical reported, ` +
    `${allowed.length} allowlisted, ${blocking.length} blocking.`,
);

if (blocking.length > 0) {
  console.error('\naudit-gate: failing. Add a reasoned allowlist entry or upgrade the package.');
  process.exit(1);
}

process.exit(0);
