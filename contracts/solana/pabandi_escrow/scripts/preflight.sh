#!/usr/bin/env bash
# Preflight for an escrow v2 deploy.
#
# Read-only against the clusters: it checks that the declared program id, the
# local keypair and the built binary agree, runs the test suite, and reports
# whether the program exists on devnet/mainnet. It never deploys.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PROGRAM_ID="EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc"
KEYPAIR="target/deploy/pabandi_escrow-keypair.json"
SO="target/deploy/pabandi_escrow.so"

fail() { echo "FAIL: $*" >&2; exit 1; }

echo "== 1. declared id vs program keypair"
DECLARED="$(grep -oE 'declare_id!\("[A-Za-z0-9]+"\)' programs/pabandi_escrow/src/lib.rs | grep -oE '[A-Za-z0-9]{32,}' | head -1)"
[ "$DECLARED" = "$PROGRAM_ID" ] || fail "lib.rs declares $DECLARED, expected $PROGRAM_ID"
[ -f "$KEYPAIR" ] || fail "missing $KEYPAIR"
KEYPAIR_ID="$(solana address -k "$KEYPAIR")"
[ "$KEYPAIR_ID" = "$PROGRAM_ID" ] || fail "keypair is $KEYPAIR_ID, expected $PROGRAM_ID"
echo "   ok: $PROGRAM_ID"

echo "== 2. build"
anchor build >/dev/null
[ -f "$SO" ] || fail "missing $SO"
echo "   ok: $SO ($(stat -c %s "$SO") bytes, rent $(solana rent "$(stat -c %s "$SO")" | grep -oE '[0-9.]+ SOL'))"

echo "== 3. tests"
cargo test --quiet
echo "   ok"

echo "== 4. cluster state (read-only)"
for CLUSTER in devnet mainnet-beta; do
  if solana program show "$PROGRAM_ID" --url "$CLUSTER" >/dev/null 2>&1; then
    echo "   $CLUSTER: deployed"
  else
    echo "   $CLUSTER: not deployed"
  fi
done

echo "== 5. deploy wallet"
solana address
solana balance --url devnet | sed 's/^/   devnet balance: /'

echo "Preflight complete. Nothing was deployed."
