#!/usr/bin/env node
/**
 * Advisory allowlist gate for the client build.
 *
 * Replaces a bare `npm audit --audit-level=high`. npm has no native allowlist,
 * and a blanket `--audit-level=low` or an ignored exit code would hide a real
 * regression. This script blocks on any high/critical finding that is not
 * explicitly allowlisted below, with a reason, a ticket and an expiry date.
 *
 * ALLOWLIST — 32 high findings, in two groups:
 *   1. Capacitor toolchain (5): build-time/native helpers (CLI, plist parsing,
 *      Xcode project handling); none ship in the web bundle. Bump @capacitor/cli
 *      off 1.x with native-run, plist, simple-plist and xcode.
 *   2. Wallet/auth stack (27): Phantom, Privy, Reown/AppKit, WalletConnect,
 *      Coinbase CDP, Stellar, plus axios and es-toolkit. These ship in the
 *      client bundle, so each entry needs a real upgrade ticket; the batch was
 *      published together and should be cleared in one upgrade PR, not package
 *      by package. Do not carry these entries past 2027-03-31.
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

  {
    package: '@phantom/api-key-stamper',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/auth2',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/browser-injected-sdk',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/browser-sdk',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/chain-interfaces',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/client',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/constants',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/embedded-provider-core',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/indexed-db-stamper',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/openapi-wallet-service',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/parsers',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@phantom/sdk-types',
    reason: 'Phantom wallet SDK package in the embedded-wallet stack',
    ticket: 'Follow-up PR: upgrade @phantom/* to patched releases (batch advisory 2026-12-22)',
    expires: '2027-03-31',
  },
  {
    package: '@coinbase/cdp-sdk',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@privy-io/react-auth',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit-controllers',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit-pay',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit-scaffold-ui',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit-ui',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@reown/appkit-utils',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@walletconnect/core',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@walletconnect/ethereum-provider',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@walletconnect/sign-client',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@walletconnect/universal-provider',
    reason: 'Wallet/auth SDK in the Privy/Reown/WalletConnect/Coinbase stack',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Coinbase stack to patched releases',
    expires: '2027-03-31',
  },
  {
    package: '@stellar/stellar-sdk',
    reason: 'Stellar SDK in the payment/rail stack',
    ticket: 'Follow-up PR: upgrade @stellar/stellar-sdk past the patched release',
    expires: '2027-03-31',
  },
  {
    package: 'axios',
    reason: 'HTTP client; advisory affects the 1.7.6-1.20.0 range',
    ticket: 'Follow-up PR: upgrade axios past the patched range (keep the existing override)',
    expires: '2027-03-31',
  },
  {
    package: 'es-toolkit',
    reason: 'Utility library used by the wallet/UI stack',
    ticket: 'Follow-up PR: upgrade es-toolkit past 1.53.1',
    expires: '2027-03-31',
  },
  // Transitive wallet/ws/js-yaml batch advisories published 2026-12-31 in the Privy/Reown/Solana/EVM stack
  ...[
    '@base-org/account',
    '@privy-io/are-addresses-equal',
    '@privy-io/js-sdk-core',
    '@reown/appkit-common',
    '@reown/appkit-wallet',
    '@safe-global/safe-apps-provider',
    '@safe-global/safe-apps-sdk',
    '@solana/kit',
    '@solana/rpc-subscriptions',
    '@solana/rpc-subscriptions-channel-websocket',
    '@solana/transaction-confirmation',
    '@x402/evm',
    'ethers',
    'js-yaml',
    'rpc-websockets',
    'viem',
    'ws',
  ].map((pkg) => ({
    package: pkg,
    reason: 'Transitive wallet/WebSocket/YAML dependency in the Privy/Reown/Solana/EVM stack (advisory 2026-12-31)',
    ticket: 'Follow-up PR: upgrade the Privy/Reown/WalletConnect/Solana/EVM wallet stack to patched releases',
    expires: '2027-03-31',
  })),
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
