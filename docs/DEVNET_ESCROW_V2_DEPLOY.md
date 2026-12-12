# Escrow v2 — devnet / mainnet deploy runbook

Status: prepared 2026-12-11. The program is **not deployed** on devnet or
mainnet under `EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc`.

## Verified current state

| Check | Result |
| --- | --- |
| `declare_id!` | `EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc` |
| Program keypair | `target/deploy/pabandi_escrow-keypair.json` → same address |
| `solana program show … --url devnet` | account not found |
| `solana program show … --url mainnet-beta` | account not found |
| CLI wallet | `yerjweiTWSvQHx9vKMZzfdV49czozPspx5xSuzxhwwN` (`~/.config/solana/id.json`) |
| Wallet SOL (devnet) | 0 |
| Faucet | `solana airdrop` is rate-limited |
| Rent-exempt for the built `.so` (611,576 bytes) | 1.575 SOL |
| Deploy buffer (same size, refunded after deploy) | ~1.575 SOL |
| Practical minimum | **~3.2 SOL + fees** on the deploying wallet |

This matters beyond devnet: `solana_escrow.service.ts` defaults to this program
id on `SOLANA_RPC_URL`. If production does not override
`SOLANA_ESCROW_PROGRAM_ID`, every on-chain escrow call fails. Confirm that
secret before relying on the escrow flows.

## Path A — verify on a local validator (no SOL needed)

This is the only path that can run today without funding.

```bash
cd contracts/solana/pabandi_escrow
anchor build

# Terminal 1: local validator with the program loaded at the real id.
solana-test-validator --reset \
  --bpf-program EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc \
  target/deploy/pabandi_escrow.so \
  --ledger /tmp/pabandi-test-ledger

# Terminal 2: the Rust/LiteSVM suite (already fast and self-contained).
cargo test

# Optional TS integration suite against the local validator.
ANCHOR_PROVIDER_URL=http://127.0.0.1:8899 \
ANCHOR_WALLET=$HOME/.config/solana/id.json \
  npx ts-mocha -p ./tsconfig.json -t 1000000 tests/*.ts
```

## Path B — deploy to devnet

Prerequisite: fund the wallet with ~3.2 SOL (faucet.solana.com, or transfer
from another devnet wallet).

```bash
cd contracts/solana/pabandi_escrow

# 1. Build and confirm the id matches the keypair.
anchor build
solana address -k target/deploy/pabandi_escrow-keypair.json   # must print EUSLC…

# 2. Deploy. Anchor uses the keypair in target/deploy automatically.
anchor deploy --provider.cluster devnet

# 3. Confirm the account and its upgrade authority.
solana program show EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc --url devnet

# 4. Publish the IDL so clients can read the v2 accounts.
anchor idl init -f target/idl/pabandi_escrow.json \
  EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc --provider.cluster devnet
```

Then run a real v2 cycle on devnet (initialize → add milestone → fund →
request → challenge → resolve → refund) and check that the backend indexer
stores the events. Do not move to mainnet until that cycle passes.

## Path C — mainnet rollout

Do not deploy to mainnet from the hot wallet. The upgrade authority must be the
Squads multisig vault, and the program keypair must be handled as a
deployment secret.

1. Decide the upgrade authority (Squads vault) and create the program under it
   (`solana program deploy --program-id … --upgrade-authority <vault>`).
2. Verify the deployed program hash matches the audited build:
   `solana program dump <id> deployed.so --url mainnet-beta` then compare with
   `sha256sum`.
3. Publish the IDL.
4. Open a single small escrow (e.g. 1 USDC), run the full lifecycle, and
   reconcile the indexer before raising limits.
5. Keep the previous `.so` for rollback. An upgrade back to it is possible;
   deleting the program is not while escrows exist.

## Rollback and key handling

- Keep every built `.so` you deploy, named by git commit.
- Upgrade authority = multisig. The program keypair is only needed for the
  first deploy; upgrades are signed by the authority.
- Never put the program keypair or upgrade-authority key in the API runtime.
- The backend oracle key is a separate key and must not be the upgrade
  authority.

## Preflight

`scripts/preflight.sh` checks the id/keypair match, builds, runs the tests, and
reports the deployment state on both clusters.
