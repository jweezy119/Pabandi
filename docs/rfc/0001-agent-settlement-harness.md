# RFC 0001 — The Pabandi Agent Settlement Harness

- **Status:** Proposed
- **Date:** 2026-12-09
- **Editors:** Pabandi Engineering
- **Related:** `docs/decisions/0001-dispute-as-sulha-substrate.md`,
  `docs/MIGRATION_ALIYUN_TO_NEON_FLY_CF.md`, `ADVANCED_ROADMAP.md`,
  `property-os-architecture.md`

---

## 1. Summary

Pabandi should stop being "a booking app that uses escrow" and become the
**verifiable settlement harness for humans and AI agents**: a protocol where a
counterparty presents a **Passport**, locks **Escrow**, and, if the two sides
disagree, enters **Sulha** arbitration — with every action producing a
cryptographic receipt.

One sentence:

> Pabandi is the trust and settlement layer that any agent or business calls
> before it transacts: it proves who the counterparty is, moves money only on
> verified outcomes, and produces an auditable receipt of what happened.

This RFC defines the target architecture, the on-chain account and instruction
changes, the receipt format, the MCP/A2A surface, the threat model, and a
phased build order. It is a proposal; nothing here is shipped until the phases
in §9 land.

---

## 2. Motivation

### 2.1 What already exists

The hard primitives are already in the repository:

| Primitive | Location | Reality today |
| --- | --- | --- |
| Non-custodial escrow | `contracts/solana/pabandi_escrow/programs/pabandi_escrow/src/lib.rs` | Deposit, release, dispute, resolve, refund, attestations. Single oracle authority. |
| Trust protocol | `server/src/protocol/ptp.spec.ts` | Risk bands A–E, agent capability passports. HMAC-SHA512 signed. |
| Selective disclosure | `server/src/trust/sdJwt.service.ts` | SD-JWT with ES256 and a published JWKS. |
| Trust data engine | `server/src/trust/trust-core.ts`, `predictiveEngine.service.ts`, `bookingRisk.service.ts` | Payment/delivery/show-up scores (0–1000), event-sourced, on-chain attestation writer. |
| Agent surface | `server/src/mcp/pabandiMcpServer.ts`, `agentHmac.middleware.ts` | ~40 MCP tools, HMAC request signing, scopes, spend limits, audit log. |
| Agent payments | `services/x402-mcp` | Rust x402 gateway: 402 challenge, verify, settle USDC on Solana, authorization-only settlement. |
| Settlement rails | `server/src/services/rail-router.service.ts`, `server/src/payments/rails` | Stripe, Square, Safepay, PayPal, crypto, Token-2022. |

### 2.2 What is missing

1. **Verifiable trust.** PTP is HMAC-symmetric: a third party cannot verify an
   attestation without Pabandi's secret, and anyone holding the secret can mint
   one. The VC/SD-JWT path already does this correctly; PTP does not.
2. **Trust-minimized escrow.** One oracle key can release funds and decide
   disputes. That is a custodian with extra steps.
3. **A real dispute layer.** `Dispute` rows exist (`docs/decisions/0001`), but
   Sulha — evidence, arbitration, resolution states, appeal — is not built.
4. **Agent accountability.** Requests are signed, but there is no durable,
   verifiable record of *what an agent did, what it paid, and whether policy
   allowed it*. Replay protection is an in-memory `Map`, so it breaks across
   instances.
5. **Honest cryptography.** `server/src/services/zkTrustProof.service.ts`
   generates a string that starts with `zkp_bbs_`; it is not a zero-knowledge
   proof.

### 2.3 Why this direction

The market is moving from "apps that people click" to "agents that transact."
The scarce resource in that world is not another payment rail or another
model — it is **a neutral, verifiable answer to three questions**:

1. Who is this counterparty, and what are they allowed to do?
2. Where is the money, and under what conditions does it move?
3. If we disagree, who decides, and on what evidence?

Pabandi already has partial answers to all three. Composing them into a
protocol is a much larger and more defensible outcome than any single vertical
app.

---

## 3. Goals and non-goals

### Goals

- Make every trust claim independently verifiable (offline where possible).
- Remove the single oracle from the escrow happy path.
- Give agents a passport, a policy, a budget, a payment path, and a receipt.
- Preserve non-custody: Pabandi never holds customer funds outside a program
  vault it cannot unilaterally spend.
- Stay chain-agnostic and standards-aligned (MCP, A2A, AP2, W3C VC, x402).
- Keep the booking app and Property OS as consumers of the same primitives.

### Non-goals

- Issuing a new investment token or promising yield.
- Building a general-purpose L1/L2.
- Replacing Stripe/Square/local rails. The rail router abstracts them.
- Reimplementing the MCP tool logic in Rust. The gateway stays a gateway.
- Custody of fiat or crypto beyond program-controlled escrow vaults.

---

## 4. Architecture

```
                    ┌──────────────────────────────────────────────┐
   humans / SMEs ──►│  Booking OS · Property OS · API buyers       │
                    └──────────────────┬───────────────────────────┘
                                       │
   AI agents ─────►┌───────────────────▼───────────────────────────┐
   (MCP / A2A /    │           AGENT SETTLEMENT HARNESS             │
    AP2 clients)   │  Passport · Policy · Budget · Receipts         │
                    └───────┬───────────────┬───────────────┬───────┘
                            │               │               │
                    ┌───────▼─────┐  ┌──────▼──────┐  ┌─────▼──────┐
                    │  PASSPORT   │  │   ESCROW    │  │   SULHA    │
                    │  (identity) │  │ (collateral)│  │ (disputes) │
                    └───────┬─────┘  └──────┬──────┘  └─────┬──────┘
                            │               │               │
                    ┌───────▼───────────────▼───────────────▼──────┐
                    │        SETTLEMENT ADAPTERS (rail router)      │
                    │  Solana · EVM · Stellar · Stripe · Square ·   │
                    │  Safepay · PayPal · x402/USDC                 │
                    └───────────────────┬──────────────────────────┘
                                        │
                    ┌───────────────────▼──────────────────────────┐
                    │  EVIDENCE & RECEIPT LOG (Arweave / R2 + root) │
                    └──────────────────────────────────────────────┘
```

### 4.1 Passport

**Today:** PTP HMAC attestations, agent capability passports, SD-JWT band
disclosure, ES256 VC keys.

**Target:**

- PTP attestations become W3C Verifiable Credentials, signed **ES256 or
  Ed25519** with the published key at
  `/.well-known/pabandi-keys.json`. HMAC remains only for legacy verification.
- Subject identifiers use `did:pkh` (wallet-bound) plus an opaque Pabandi
  passport ID. No PII in the credential.
- SD-JWT selective disclosure (already implemented) becomes the default
  presentation format. Claims disclosed: `trustBand`, `bandLabel`, `scale`,
  `capabilities`, `guarantee`, `expiry` — never raw scores or identity.
- A credential **status list** (BitstringStatusList) is published for
  revocation, and a Merkle root of issued/revoked credentials is anchored on
  Solana and Arweave daily.
- Real predicate proofs replace the mocked ZK: either a Noir circuit for
  "score ≥ threshold without revealing score" or BBS+ selective disclosure.
  Until one ships, the mock is removed and the docs stop claiming ZK.

### 4.2 Escrow v2

**Today:** `EscrowState` with one oracle; `release_escrow` and
`resolve_dispute` are oracle-only.

**Target account layout** (new program version; old escrows remain readable):

```rust
#[account]
pub struct EscrowStateV2 {
    pub version: u8,
    pub reservation_id: [u8; 32],       // fixed-size; hash of external id
    pub customer: Pubkey,
    pub business: Pubkey,
    pub platform: Pubkey,              // fee recipient authority
    pub mint: Pubkey,
    pub policy_hash: [u8; 32],         // hash of signed terms + policy document
    pub terms_hash: [u8; 32],
    pub total_amount: u64,
    pub funded_amount: u64,
    pub platform_fee_bps: u16,
    pub release_mode: ReleaseMode,     // Oracle | Optimistic | Milestone
    pub challenge_window: i64,         // seconds
    pub dispute_bond: u64,
    pub deadline: i64,
    pub status: EscrowStatusV2,
    pub created_at: i64,
    pub nonce: u64,
    pub state_bump: u8,
    pub vault_bump: u8,
}

#[account]
pub struct MilestoneState {
    pub escrow: Pubkey,
    pub index: u8,
    pub amount: u64,
    pub released: u64,
    pub evidence_hash: [u8; 32],
    pub release_requested_at: i64,
    pub status: MilestoneStatus,       // Pending | Requested | Challenged | Released | Refunded
}
```

**Instructions:**

| Instruction | Signer | Behaviour |
| --- | --- | --- |
| `initialize_escrow_v2` | customer + oracle | Creates state and vault; commits policy hash. Does not move funds. |
| `fund_escrow` | customer | Transfers the DRPE-priced deposit. Idempotent by nonce. |
| `submit_evidence` | customer or business | Writes an evidence hash for a milestone. |
| `request_release` | business | Starts the challenge window. |
| `challenge_release` | customer | Posts bond; moves milestone to `Challenged`. |
| `release` | anyone (crank) | After the window, if unchallenged, pays the milestone. |
| `resolve_challenge` | arbitration authority | Splits funds using a signed resolution receipt hash. |
| `refund_remaining` | customer | After deadline, returns unreleased funds. |
| `close_escrow` | customer | Closes the vault and state, reclaims rent. |

**Governance changes:**

- `ProtocolConfig.admin` and `.oracle` must be a **Squads multisig vault**,
  with a timelock on `update_config`.
- The program upgrade authority moves to the same multisig.
- Add `paused` circuit breaker and a per-escrow emergency freeze.
- Attestation issuance gains an **issuer registry**: multiple bonded issuers,
  each with a stake that can be slashed on a successful fraud challenge.
  Today only the single oracle can issue, and attestations are unrevocable by
  anyone else.

**Optimistic release (the key change):** the oracle disappears from the happy
path. Business requests release with evidence; customer has `challenge_window`
to object with a bond; only a challenged escrow reaches arbitration. This
converts "trust the oracle" into "challenge if you disagree," which is a
strictly smaller trust surface.

### 4.2.1 Phase 1 implementation notes (2026-12-11)

The first implementation (`contracts/solana/pabandi_escrow`, PR #59) added
three rules that were not explicit above but that the design needs:

- **Reservation accounting.** `request_release` reserves the milestone amount
  (`reserved_amount`). Several milestones can no longer be promised the same
  vault balance.
- **No release/refund race.** After the deadline, a refund is refused while any
  release is still reserved. A release requested before the deadline can still
  be settled afterwards.
- **Arbitration timeout.** `arbitration_window` (0 disables it) lets anyone
  settle a stalled challenge after it elapses, but only with the fixed neutral
  split (50/50) and with the bond returned to the customer. Without this, an
  unresponsive arbitration authority could freeze funds indefinitely; with an
  unrestricted split, whoever settled could award themselves the pot.

Still open in Phase 1: a request bond on the business side, graduated bond
outcomes, a multi-issuer attestation registry with slashing, and Squads
multisig governance of `ProtocolConfig` and the program upgrade authority.

### 4.3 Sulha

`Dispute` remains the durable row (`docs/decisions/0001`). Sulha is the
workflow on top:

1. **Intake:** the dispute references an escrow, milestone, and evidence
   hashes.
2. **Evidence:** files are encrypted, stored on R2/Arweave, and referenced by
   content hash. The chain stores only the hash and a reason hash.
3. **AI recommendation:** a model summarizes the evidence against the signed
   terms and emits a recommendation with citations and a confidence score.
   AI is **advisory**. It never has release authority.
4. **Arbitration:** a bonded arbiter panel (initially Pabandi-appointed,
   eventually a curated pool) votes. Resolution produces a signed receipt
   (`resolution_hash`) that the multisig submits on-chain.
5. **Appeal:** one appeal level, with the losing party's bond at risk.
6. **Accounting:** arbiter bonds are slashed for overturned decisions.

The on-chain program only needs to verify the arbitration authority signature
and store the resolution hash; the panel mechanics can be off-chain at first
and progressively decentralized.

### 4.4 Agent Settlement Harness

This is the product surface that makes the protocol usable by agents.

**Passport grant:** an agent receives a scoped credential:

```json
{
  "subject": "did:pkh:solana:...",
  "agentId": "agt_123",
  "owner": "usr_456",
  "capabilities": ["act:book", "act:transfer:under:100USD", "scope:biz_789"],
  "spendLimitUsd": 100,
  "expiresAt": "2026-12-10T00:00:00Z",
  "policyId": "pol_abc"
}
```

**Policy engine:** deterministic, outside the model. It answers
`allow | deny | require_human` for `(tool, amount, counterparty, passport)`
using spend caps, velocity limits, trust-band thresholds, and tool allowlists.
The LLM proposes; the policy engine disposes.

**Signed requests:** replace HMAC-in-memory with Ed25519 request signatures and
a Redis-backed nonce/seen cache shared across instances. Keep HMAC as a legacy
mode until all agent keys rotate.

**Receipts:** every tool call emits a signed receipt (see §5). Receipts chain
per agent (`prev` hash) and are batched into a Merkle tree whose root is
anchored on-chain or on Arweave. This is a transparency log for agent
behaviour: *proof of what happened, not a log we promise to keep.*

**Payments:** x402 for metered tool calls (already implemented), plus
escrow-backed channels using the `upto` scheme so an agent pays for an outcome
rather than an invocation. Settlement is reconciled by the worker; the gateway
must not be the only record of a payment.

**Interop:** MCP first, then A2A agent cards, then AP2-style mandates. The
harness should be adoptable by an agent that has never heard of Pabandi.

### 4.5 Settlement adapters

Keep Solana as the fast path and the Anchor program as the reference
implementation. Treat every other chain and rail as an adapter behind the rail
router, with the same policy/evidence model:

- Solana: Anchor escrow (reference), USDC and Token-2022.
- EVM: existing Solidity contracts (`contracts/PabandiEscrow.sol`) as a
  compatibility adapter.
- Stellar: client dependencies already exist; add as a low-fee remittance
  path.
- Fiat: Stripe, Square, Safepay, PayPal through the rail router.
- x402/USDC: metered agent payments.

The protocol owns policy and evidence; the chain owns final settlement.

---

## 5. Receipt format (v1)

Receipts are canonical JSON, signed with the issuer's Ed25519 key, and hash
chained per agent.

```json
{
  "v": 1,
  "id": "rcpt_01J...",
  "issuedAt": "2026-12-09T12:34:56Z",
  "issuer": { "id": "did:web:api.pabandi.com", "kid": "pabandi-harness-1" },
  "agent": {
    "id": "agt_123",
    "owner": "usr_456",
    "passportJti": "vc_789"
  },
  "request": {
    "protocol": "mcp",
    "method": "tools/call",
    "tool": "pabandi_create_booking",
    "argsHash": "sha256:...",
    "nonce": "b64:...",
    "idempotencyKey": "..."
  },
  "policy": {
    "policyId": "pol_abc",
    "decision": "allow",
    "spendLimitUsd": 100,
    "spendUsedUsd": 12.5,
    "requiresHuman": false
  },
  "result": {
    "status": "ok",
    "outputHash": "sha256:...",
    "errorCode": null
  },
  "payment": {
    "scheme": "x402",
    "rail": "solana-mainnet",
    "asset": "USDC",
    "amountAtomic": "1000",
    "txSignature": "5x...",
    "settled": true
  },
  "attestations": [
    { "type": "escrow.released", "reference": "esc_..." }
  ],
  "prev": "sha256:...",
  "sig": { "alg": "EdDSA", "value": "b64:..." }
}
```

**Verification:** recompute the canonical hash, verify the signature against
the issuer JWKS, verify `prev` against the prior receipt, and verify Merkle
inclusion against an anchored root. All of this works offline except the root
lookup.

**Sensitivity:** `argsHash`/`outputHash`, not raw payloads. Raw data stays with
the caller or encrypted evidence store. Receipts prove integrity without
becoming a PII repository.

---

## 6. Interface surface

### 6.1 MCP tools to add

| Tool | Purpose |
| --- | --- |
| `pabandi_passport_present` | Present a passport and capability set. |
| `pabandi_policy_check` | Evaluate a proposed action without executing it. |
| `pabandi_escrow_open` | Create an escrow from a booking or deal. |
| `pabandi_escrow_fund` | Fund a milestone. |
| `pabandi_escrow_request_release` | Request release with evidence. |
| `pabandi_escrow_challenge` | Challenge a release. |
| `pabandi_escrow_dispute` | Open a Sulha case. |
| `pabandi_receipt_get` | Fetch a receipt by id. |
| `pabandi_receipt_verify` | Verify a receipt offline or against a root. |
| `pabandi_trust_verify_vc` | Verify a Passport VC. |
| `pabandi_payment_pay` | x402 payment for an outcome or call. |

### 6.2 A2A

Extend `/.well-known/agent.json` with:

```json
{
  "extensions": {
    "pabandi.passport": { "verify": "https://api.pabandi.com/api/v1/trust/verify" },
    "pabandi.receipts": { "format": "rcpt/1", "verify": "https://api.pabandi.com/api/v1/receipts/verify" },
    "pabandi.settlement": { "schemes": ["x402"], "escrow": "solana" }
  }
}
```

---

## 7. Threat model

| Threat | Mitigation |
| --- | --- |
| Oracle key compromise | Optimistic release removes it from the happy path; multisig + timelock + pause for the rest. |
| Admin/upgrade key compromise | Squads multisig, timelock, immutable program option after audit. |
| Agent key compromise | Scoped capabilities, short expiry, spend caps, revocation list, per-tool policy, Redis replay cache. |
| Replay across instances | Shared nonce cache in Redis; idempotency keys; timestamp window. |
| Prompt injection into tool use | `aiGuard` sanitization, deterministic policy engine outside the model, tool allowlist, no model-to-key authority. |
| Evidence tampering | Content-addressed storage; hashes on-chain; signed submission. |
| Malicious arbiter | Bonds + slashing + appeal + public resolution receipts. |
| Fake AI arbitration | AI advisory only; signed human/panel resolution; audit trail. |
| PII leakage | No PII on-chain; SD-JWT disclosure; encrypted evidence with retention limits. |
| Payment double-settle | Gateway authorization-only, worker reconciliation, on-chain idempotency by nonce. |
| Chain/bridge risk | No wrapped-asset custody; adapters settle natively; protocol state is chain-agnostic. |
| Regulatory (money transmission) | Program-controlled vaults, licensed partners for fiat, no Pabandi custody of customer funds. |

---

## 8. Privacy and compliance

- Passport credentials disclose a band, not a score; SD-JWT lets the holder
  choose claims.
- Evidence is encrypted at rest, hash-referenced, and deleted on a schedule.
- Receipts store hashes, not payloads.
- The reliability model trains on outcomes; any external data product exposes
  aggregates and consent-based credentials, not raw user history.
- The `$PAB` token stays outside the escrow and attestation path. Trust must
  not depend on token price. The existing "zero token risk" language and the
  `$PAB` utility docs must be reconciled explicitly rather than left in
  conflict.

---

## 9. Build order

Ordered by credibility leverage, not by demo appeal.

### Phase 0 — Credibility fixes (2–4 weeks)

- PTP: ES256/Ed25519 signing + JWKS; deprecate HMAC issuance.
- Replay protection: move `seenSignatures` to Redis.
- Escrow: move admin/oracle to Squads multisig; add pause.
- Remove the mocked ZK claim from `zkTrustProof.service.ts` and any docs that
  repeat it, or implement a real circuit.
- Publish `/.well-known/pabandi-keys.json` accurately.

**Exit:** an outside developer can verify a PTP attestation without contacting Pabandi.

### Phase 1 — Escrow v2 on devnet (4–6 weeks)

- Implement `EscrowStateV2`, `MilestoneState`, optimistic release, challenge
  bonds, and resolution receipt hash.
- Anchor tests + LiteSVM/Surfpool integration tests; adversarial tests for
  replay, double release, unauthorized split, token-2022 fee-on-transfer.
- Backend adapter and SDK updates; keep v1 escrows readable.

**Exit:** a full create → fund → request → challenge → resolve → close cycle on devnet, with no single key able to release funds alone.

### Phase 2 — Harness and receipts (4–6 weeks)

- Receipt schema, canonicalization, signing, chaining, Merkle batching.
- Policy engine + passport grants.
- MCP tools in §6.1; SDK in `sdks/js-mcp`; docs and conformance tests.
- Anchor roots on Arweave (or Solana memo) for a pilot.

**Exit:** an external agent can call a tool, get a receipt, and verify it offline.

### Phase 3 — Payments and worker (2–4 weeks)

- Deploy the worker on Fly (the current `fly.toml` only runs the API).
- x402 outcome settlement + `upto` channels; reconciliation against the chain.
- Durable queue, outbox, idempotency, and alerting.

**Exit:** no payment is recorded only in the gateway's memory.

### Phase 4 — Sulha (6–8 weeks)

- Evidence registry, AI recommendation with citations, Arbiter model, appeal.
- Resolution receipts and on-chain submission.
- Pilot with real disputes from bookings.

**Exit:** median resolution under 72 hours with a signed, auditable record.

### Phase 5 — Market (ongoing)

- Guarantee pool backed by a treasury and priced by risk band.
- API tiers: verify, passport, escrow, receipts.
- Property OS as the first enterprise vertical on the same primitives.

---

## 10. Success metrics

| Metric | Why it matters |
| --- | --- |
| Share of bookings with escrow | Product-market fit for collateral |
| Dispute rate and median resolution time | Sulha working |
| External passport verifications | Protocol adoption |
| Agent calls with verified receipts | Harness adoption |
| x402 settled volume and reconciliation delta | Payment integrity |
| API MRR and merchant retention | Business health |
| Fraud/no-show reduction vs control | The original thesis, measured |

---

## 11. Open questions

1. Legal structure for escrow and guarantee operations per market
   (Pakistan, US, GCC).
2. Arbiter selection and compensation; how quickly to decentralize the panel.
3. Whether `$PAB` remains a utility/collateral token or is removed from the
   trust path entirely.
4. Which second chain (EVM vs Stellar) gets the first production adapter.
5. Capital source and accounting for the guarantee pool.
6. Whether the harness spec is published as an open standard (recommended) or
   kept proprietary.

---

## 12. Alternatives considered

- **Stay an app + API company.** Lower complexity, but the moat is the
  proprietary dataset only, and every player with distribution can undercut
  the app. The protocol is what makes the dataset portable and defensible.
- **Agent framework/marketplace instead of a harness.** Crowded, model-
  dependent, and commoditized quickly. The durable position is the settlement
  and verification layer underneath every framework.
- **Full on-chain arbitration.** Too slow, expensive, and evidence-heavy for
  the near term. Optimistic escrow + off-chain Sulha with on-chain resolution
  receipts is the pragmatic middle.
- **Keep the single oracle.** Simplest to ship, but it contradicts the
  non-custodial claim and caps every enterprise conversation.
- **Token-first.** Rejected. It would import speculative incentives into a
  trust product whose core value is neutral verification.

---

*Wada pura karo. Inaam pao.*
