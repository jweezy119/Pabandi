# Dependency advisory triage

Recheck with:

```bash
npm audit --omit=dev --json        # in root, client and server
```

## Current posture

| Workspace | Total | Critical | High | Moderate |
|---|---:|---:|---:|---:|
| root | 0 | 0 | 0 | 0 |
| client | 5 | 0 | 0 | 5 |
| server | 15 | 0 | 0 | 14 (+1 low) |

## Applied fixes

- Removed unused packages carrying critical/high advisories: `passport-twitter`, `nodemailer`, `@raydium-io/raydium-sdk-v2`, `@solana/spl-token`, `@coral-xyz/anchor`, `bigint-buffer`.
- Replaced `@solana/spl-token` and Anchor with direct web3.js instructions via the maintained `@solana-program/token`.
- Pinned `axios` 1.20.0 and overrode nested copies.
- Upgraded server Zod to 4.6.7 and overrode nested Zod 3 copies in both workspaces.
- Upgraded `uuid` to 11.1.1 in server and overrode it in client — this removed 28 server and 13 client moderate advisories.
- Added `openapi.json`, regenerated agent manifests, and fixed the docs sync scripts.

## Accepted moderate risks

### Client (5)
- `@phantom/*`, `@solana/web3.js` (v1), `jayson`, `stream-json` — all require a major wallet/platform migration. npm's suggested "fix" is `@solana/web3.js` v3, incompatible with the hand-built escrow instructions and existing wallet code. Compensating control: `npm run verify:escrow` pins the instruction contract, and the oracle verifier allowlists only the expected program/discriminator.
- `react-router` / `react-router-dom` — open-redirect issue fixed only in v7 (major). Routes use fixed internal paths and no user-controlled redirect targets.

### Server (14)
- `firebase-admin` / `@google-cloud/*` / `google-gax` / `teeny-request` — require `firebase-admin` v14 major upgrade; used for push notifications only.
- `@metaplex-foundation/*`, `merkletreejs`, `web3-utils`, `bn.js`, `number-to-bn` — compressed-NFT dependencies requiring an `mpl-bubblegum` major upgrade; not in the escrow critical path.
- `swagger-jsdoc` → `glob`/`minimatch` — build-time documentation generation only, not runtime request handling.

These are tracked here rather than silently ignored. Revisit when the corresponding provider SDK majors are scheduled.

## Live escrow validation

`npm run verify:escrow -- --live` currently reports the offline contract as consistent but the program ID is **not deployed on devnet**. Deploy `contracts/solana/pabandi_escrow` (or set `SOLANA_ESCROW_PROGRAM_ID` to an already-deployed program) before treating live escrow flows as verified.
