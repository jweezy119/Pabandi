# Pabandi Passport — Verification Evidence & Manual Review (Spec + Slice 1)

Status: draft, for review. No deploy. This document defines the data model, the
eligibility rule, the manual verification workflow, and the compliance boundaries
for confirming licenses, insurance, identity and quality for businesses and
workers.

Scope: auto repair and home services, US-first. Slice 1 is manual/frugal
verification using public records and document review. No third-party KYC/KYB
provider is integrated in Slice 1; the model leaves a clean path for one later.

---

## 1. Problem and non-goals

A business listing or worker profile currently has a boolean-ish trust signal and,
for suppliers, two hash fields (`Business.licenseOrRegHash`,
`Business.insuranceProofHash`). A hash proves a file was stored. It does not prove
the licence is current, belongs to that business, covers the work, or was checked
by anyone.

Non-goals for Slice 1:

- Not a background-check or consumer-reporting agency. It does not decide
  employment or contract eligibility for an individual.
- Not an insurance broker and not a guarantee of coverage. It verifies a
  certificate of insurance was supplied and is current, not that a claim will pay.
- Not a replacement for state licensing boards, insurers, or courts. It records
  what Pabandi (or a reviewer) checked, where, when, and until when.
- No blockchain, no wallet, no escrow language on the daily passport card.

---

## 2. Actors and roles

| Actor | Sees | Can do |
|---|---|---|
| Public / customer | Safe summary only | View status, issuer, dates, source label, separate quality signals |
| Business owner / worker | Their own evidence, including identifier and document metadata | Submit/confirm their own evidence, view review status, view audit of their own items |
| Reviewer (`OPERATOR`) | Review queue, evidence detail, audit | Record results, approve, reject, revoke, expire |
| Admin (`ADMIN`) | Everything | Everything reviewers can do, plus configuration/override with audit |

Slice 1 uses `OPERATOR` as the reviewer seat and `ADMIN` for overrides. A dedicated
`VERIFIER` role is a follow-up if review duties need to be separated from
payment-operator duties.

All mutations are server-authoritative. Client role checks are cosmetic only.

---

## 3. Evidence model

One row is one claim about one holder, issued by one source, checked once. A
renewal is a new row (or a new version), never an overwrite of the old status.

```
VerificationEvidence
  id                     String   cuid
  holderType             Enum     BUSINESS | USER | WORKER
  holderId               String   user id, business id, or worker/passport id
  type                   Enum     see below
  issuer                 String?  licensing body, insurer, carrier, registrar
  jurisdiction           String?  state/province/agency, e.g. "IL", "US-IL"
  identifierNumber       String?  licence/policy/policy-number, as displayed
  issuedAt               DateTime?
  expiresAt              DateTime?  null = non-expiring (only where source says so)
  status                 Enum     see below, default UNVERIFIED
  method                 Enum?    see below
  sourceUrl              String?  canonical lookup/page used
  sourceSnapshotHash     String?  sha256 of stored snapshot, if any
  sourceStorageKey       String?  private storage key for snapshot/ID image
  checkedBy              String?  reviewer user id (or "system" for platform signal)
  checkedAt              DateTime?
  notes                  String?  reviewer notes; never a substitute for status
  metadataJson           Json?    structured extras (result code, station, etc.)
  createdAt / updatedAt  DateTime

  @@index([holderType, holderId, type, status])
  @@index([holderId, createdAt])
```

Evidence types:

| Type | Means | Primary method |
|---|---|---|
| `BUSINESS_REGISTRATION` | State/LLC/entity registration exists and is active | `MANUAL_REGISTRY_LOOKUP` |
| `TRADE_LICENSE` | Trade licence (electrician, plumber, HVAC, etc.) | `MANUAL_REGISTRY_LOOKUP` / `DOCUMENT_REVIEW` |
| `STATE_LICENSE` | State contractor or repair/dealer licence where required | `MANUAL_REGISTRY_LOOKUP` |
| `INSURANCE_COI` | Certificate of insurance from broker/insurer | `DOCUMENT_REVIEW` |
| `IDENTITY_KYB` | Business identity/KYB check (legal name, EIN, address) | `DOCUMENT_REVIEW` (provider later) |
| `IDENTITY_DOCUMENT` | Individual identity document check | `DOCUMENT_REVIEW` (provider later) |
| `SANCTIONS_DEBARMENT` | SAM.gov/debarment/sanctions screen | `OSINT_PUBLIC_RECORD` |
| `PUBLIC_DOCKET_LIEN` | Public court/lien record relevant to the business | `OSINT_PUBLIC_RECORD` |

Statuses:

`UNVERIFIED` (submitted, no result) → `PENDING` (in review) → `VERIFIED` →
`EXPIRED` (past `expiresAt`) / `REVOKED` (source or Pabandi revoked) / `REJECTED`
(did not match, expired, or not credible).

Rules:

- Only a reviewer or admin may set `VERIFIED`, `REVOKED`, or `REJECTED`.
- A row may move `VERIFIED → EXPIRED` automatically at `expiresAt` (lazy: computed
  at read time and written by a job, whichever comes first).
- `REVOKED` and `REJECTED` are terminal for that row; a new row is required to
  re-establish the claim.
- `PENDING` never satisfies an eligibility requirement.
- Any change to status, method, reviewer, or the checked-at/result fields appends
  a `VerificationAudit` row. Audit rows are never updated or deleted through the
  API.

```
VerificationAudit (append-only)
  id, evidenceId, action, fromStatus?, toStatus, method?, reviewerId?,
  notes?, metadataJson?, createdAt
  @@index([evidenceId, createdAt])
```

Append-only is enforced in Slice 1 by the service surface (no update/delete
endpoints, no Prisma update on audit rows) and by tests. A database trigger that
rejects `UPDATE`/`DELETE` on `VerificationAudit` is a follow-up once the production
bootstrap path is stable.

### Holder linkage

`holderType` + `holderId` are deliberately not a Prisma polymorphic relation:
compliance records must survive account/business deletion, and Prisma cannot
express "exactly one of three FKs". Every read resolves the holder through the
domain model and applies tenant scoping. If a holder disappears, the evidence
remains as a historical record and is reported as "holder no longer active".

---

## 4. What each source can and cannot prove

| Source | Can prove | Cannot prove |
|---|---|---|
| State/business registry (SOS) | Entity exists, legal name, status, registered agent/address | That the person operating is authorised; that insurance is current |
| State licensing board | Licence exists, holder, classification, status, expiry (where published) | Scope of every job; insurance; identity of the individual beyond the licence record |
| CourtListener / public dockets | A filing or record exists in a covered court, with a date and case number | Completeness. It is not a full background check and does not cover every court or jurisdiction. A "no record" result is not clearance. |
| SAM.gov / debarment lists | Entity/person appears or does not appear on a covered federal list | State or private debarment; non-federal sanctions. Absence is not a clean-hire certification. |
| County recorder / lien records (where accessed) | A recorded lien/claim exists with a recording reference | Whether it was satisfied, disputed, or invalid without the record |
| Document review (COI, licence image) | The document says what the reviewer read, and it matches the holder | That the document is not forged, unless the issuer/provider is verified. A reviewer can check format, issuer, number, expiry and name match, not cryptographically. |
| Platform signal | Pabandi jobs, disputes, ratings, payouts | Anything about a licence or insurance policy |

Specific conclusions:

- **Insurance is document-only.** There is no reliable free public insurance
  registry. Slice 1 accepts a certificate of insurance (COI) or equivalent from
  the business/holder, reviewed by a human: carrier, policy number, limits,
  effective/expiration, and named insured. The record should state "COI reviewed",
  never "insurance guaranteed".
- **Identity requires a document check or a compliant provider.** Name/DOB/address
  matching against public records produces false matches. Slice 1 records
  `IDENTITY_DOCUMENT` / `IDENTITY_KYB` as `DOCUMENT_REVIEW` by a reviewer, or
  `PENDING` awaiting a provider.
- **CourtListener is scoped to public business/docket/lien evidence.** It must not
  be used to set an individual's `IDENTITY_*` to `VERIFIED`, and must not deny
  anyone because a search returned no record.
- **OSINT matches are evidence of a record, not a verdict.** A match creates a
  `PUBLIC_DOCKET_LIEN` or `SANCTIONS_DEBARMENT` row in `PENDING` for review; it
  does not auto-revoke or auto-deny.

---

## 5. Vertical and jurisdiction requirements

Requirements are data, not hard-coded `if` statements in routes.
`server/src/services/passport/requirements.ts` exposes:

```
getRequirements(vertical, state): Requirement[]
```

with `Requirement = { type, mandatory, reason, expiresWhenPassed }`.

Defaults for Slice 1:

**auto_repair**
- `BUSINESS_REGISTRATION` — mandatory in all states.
- `STATE_LICENSE` — mandatory only where the state licenses repair/dealership
  activity. The default allowlist is empty and ops-maintained; adding a state is a
  config change with a test. States that do not license repair shops are therefore
  not blocked. (This is deliberately conservative: false blocks are worse than a
  later manual review, and the public card says what was checked.)
- `INSURANCE_COI` — mandatory.
- `IDENTITY_KYB` — mandatory for the business owner.

**home_services**
- `BUSINESS_REGISTRATION` — mandatory.
- `STATE_LICENSE` — mandatory for contractor/contractor-licence activity where
  the state requires it; the default config requires it for all states, with a
  per-state override list for states that do not. Trade licences
  (`TRADE_LICENSE`: electrical, plumbing, HVAC) are mandatory where the offered
  service includes that trade, and are configurable per service category.
- `INSURANCE_COI` — mandatory.
- `IDENTITY_KYB` — mandatory for the business owner.

Missing configuration must fail closed for the specific requirement (i.e. if a
state is not configured and the vertical normally requires a licence, the item
stays `PENDING` and the eligibility reason says so), never silently passes.

A holder may carry more evidence than required; extra items are displayed but do
not change eligibility.

---

## 6. Frugal manual verification workflow

1. Holder submits or a reviewer creates an evidence row: type, issuer, jurisdiction,
   identifier, issue/expiry, and the holder's document/lookup reference. Status
   starts `PENDING` (or `UNVERIFIED` if only a draft).
2. Reviewer opens the queue item. The UI shows the holder, required rule, and a
   checklist per type:
   - registry: exact legal name, entity/licence number, status, expiry, address
     match; record the canonical URL and the date/time checked.
   - COI: carrier, policy number, named insured, limits, effective/expiration;
     confirm the document is a certificate, not a marketing page.
   - identity: name/DOB/address match to the document, subject to consent;
     do not copy the full document into the public profile.
3. Reviewer attaches a snapshot: either a private storage key (`sourceStorageKey`)
   or a hash (`sourceSnapshotHash`). The snapshot is private and retention-limited.
   A URL alone is acceptable for a public lookup only if the reviewer also records
   the checked-at time; the URL may change.
4. Reviewer sets status, optional expiry, notes, and submits. The service writes
   the evidence update and an audit row in one transaction.
5. Eligibility recalculates on read and on any evidence change. There is no
   separate "verified" flag to keep in sync.

Scraping rule: reviewers use public lookups manually. Do not automate requests to
portals whose terms prohibit it. If an official API exists and permits use, it may
be used later with the same evidence record and method (`MANUAL_REGISTRY_LOOKUP`
or a future `PROVIDER_API` method).

No scraping, no bulk download, and no bypassing of access controls is part of
Slice 1.

---

## 7. Eligibility

```
evaluateEligibility({ holderType, holderId, vertical, state, now }):
  required = getRequirements(vertical, state)
  evidence = loadEvidence(holderType, holderId)
  for each requirement:
    matches = evidence where type = requirement.type
              and status = VERIFIED
              and (expiresAt is null or expiresAt > now)
              and not revoked/rejected
    if matches.length: satisfied
    else: reason = missing | pending | expired | revoked | rejected |
              wrong_jurisdiction | no_requirement_configured
  fraud = holder.trustPassport?.fraudFlag === true
  eligible = no unsatisfied requirement and not fraud
  return { eligible, reasons: [...], checkedAt, requirements: [...] }
```

Details:

- A `VERIFIED` row past `expiresAt` counts as expired (and should be written as
  `EXPIRED` by the job; the evaluator does not depend on that write).
- `PENDING`, `REJECTED`, and `REVOKED` never satisfy a requirement.
- A required type with no rows at all is `MISSING_EVIDENCE`.
- If the vertical/state rule set has no entry and the vertical requires a licence,
  the result is not eligible with `RULES_MISSING` (fail closed), not eligible.
- Fraud flag on the owner's `TrustPassport` blocks eligibility regardless of
  evidence.
- Legacy suppliers with only `licenseOrRegHash`/`insuranceProofHash` and no
  `VerificationEvidence` are **not** eligible. They appear in the review queue as
  `LEGACY_HASH_ONLY` so a human can convert them. Hash presence is never
  sufficient.
- The evaluator returns machine-readable reasons plus human text for the queue and
  passport.

`verifiedSupply.service.ts` must use this evaluator for `kybVerified`, search
results, and supply terms. The old hash-presence check is removed or kept only as
a deprecated helper that is not used by the gate.

---

## 8. Data visibility and redaction

Public/agent passport summary contains:

- holder type, display name/handle, vertical, state/region;
- per item: type label, issuer, jurisdiction, status, `checkedAt`,
  `expiresAt`, source label (e.g. "State licensing lookup"), and a short
  reviewer note only if non-sensitive;
- overall compliance status and the date the summary was generated;
- quality signals in a separate section (see below).

It never contains: `identifierNumber` in full, document images, snapshot storage
keys, hashes, reviewer names/emails, internal notes, fraud flags, or raw audit
rows.

Owner view includes `identifierNumber`, document metadata, and their own audit
history. Admin/reviewer view includes everything needed to review, including
snapshot keys.

The public statement for a completed search with no hits must be exactly of the
form:

> No public record found in [source names] on [YYYY-MM-DD].

It must never be rendered as "background clear", "clean background check",
"fully verified", or "no record" without the sources and date.

Quality signals (on-time rate, completion rate, dispute rate, rating, review
count) live in a separate section and are never presented as compliance.
A perfect quality score never compensates for a missing or expired licence/COI/
identity item.

---

## 9. Compliance guardrails

- **Consent**: before any individual identity or background check, record a
  consent row (who, what, when, purpose, version) and require it. Slice 1's manual
  identity review must be tied to an explicit consent record. Public/registry
  business checks still need a lawful basis and a notice; do not present them as
  a background check.
- **FCRA/CRA**: OSINT and public-record aggregation used to make or inform
  eligibility decisions about an individual can make the output a consumer report
  and Pabandi/its client a CRA or a user of one, regardless of whether the data is
  free. Slice 1 therefore: (a) does not use OSINT as the sole basis for denying
  work; (b) does not make individual employment/contract decisions; (c) routes any
  such decision to a compliant CRA with consent, adverse-action process, and
  dispute rights. Product copy must not promise "background check" results for
  individuals.
- **Retention**: ID images and document snapshots are private, encrypted at rest,
  and retained only as long as needed for the review plus the applicable
  requirement. Delete or redact after verification unless a legal hold applies.
  Keep the hash/metadata needed for audit. Do not store ID images in public
  responses, logs, or error messages.
- **Access**: least privilege; reviewer actions audited; cross-tenant access
  returns 404 (not 403) for holder-scoped reads so the API is not an existence
  oracle.
- **No PII in public output**: enforced by a DTO, not by component discipline.
  Tests assert the absence of forbidden keys and values.

---

## 10. API surface (Slice 1)

All under `/api/v1`.

Public (no auth):
- `GET /passport/:holderId/summary` — safe summary for a business or worker.
  404 when the holder is not publicly visible.

Owner (authenticated, own holder):
- `GET /passport/evidence` — list own evidence with identifiers/metadata.
- `POST /passport/evidence` — submit an evidence item (status starts `PENDING`).
- `POST /passport/evidence/:id/withdraw` — holder withdraws (status
  `REJECTED`/`REVOKED` with audit, depending on semantics).

Reviewer/Admin (`OPERATOR`/`ADMIN`):
- `GET /verification/queue?status=PENDING&vertical=&state=` — queue, including
  `LEGACY_HASH_ONLY` items.
- `GET /verification/evidence/:id` — detail + audit + holder context.
- `POST /verification/evidence/:id/result` — record result: status, expiry,
  method, sourceUrl, snapshotHash/storageKey, notes. Writes evidence + audit.
- `POST /verification/evidence/:id/revoke` — revoke with reason.
- `POST /verification/evidence/:id/reevaluate` — recompute eligibility (or read
  through the evaluator).

Internal/admin:
- `GET /verification/requirements?vertical=&state=` — effective rules.

Errors: 400 validation, 401 unauth, 403 role, 404 other tenant/missing, 409
invalid transition.

Rate-limit review writes lightly; they are low-volume.

---

## 11. Schema and deployment notes

Additive, nullable-only changes:

- Enums: `VerificationHolderType`, `VerificationType`, `VerificationStatus`,
  `VerificationMethod`.
- Models `VerificationEvidence` and `VerificationAudit` as in section 3.
- No changes to existing columns. `Business.licenseOrRegHash`,
  `Business.insuranceProofHash`, and `TrustPassport` fields remain for
  compatibility and legacy migration; they are not used by the gate.

Production path: this repository applies `server/sql/*.sql` at boot/pre-deploy,
not Prisma migrations alone. Therefore the same DDL must be added to a new
`server/sql/passport-verification.sql`, registered in both
`server/scripts/ensure-agent-tables.cjs` and `server/src/utils/tableBootstrap.ts`,
and a Prisma migration must be generated for CI/local. The two must agree; a
Prisma-only change will not reach production. Migration SQL must be idempotent
(`CREATE TABLE IF NOT EXISTS`, `CREATE TYPE ... IF NOT EXISTS` where supported,
`DO $$ ... $$` guards) so retries are safe.

Because the deploy hook swallows failures (`|| echo "WARN"`), a failed file must
be visible: the SQL is written so each statement is safe to re-run, and the
deploy is verified with `/health` (`schema`, `bootstrap.files`) after any real
deploy. Slice 1 does not deploy.

---

## 12. UI

**Public passport card** (business and worker)
- Header: name/handle, vertical, region.
- "Verification" section: one row per required/important item — type, issuer,
  jurisdiction, status chip, checked by (role: "Pabandi review" or "Platform"),
  checked date, expiry (or "no expiry on file"), source label.
- Overall compliance line: what is required, what is satisfied, what is pending
  or missing — in plain language, with the date.
- No-record statement only when a public search was actually run: sources + date.
- Separate "Quality" section: on-time, completion, disputes, rating, reviews.
  Label it clearly as platform signals, not compliance.
- No wallet/escrow jargon, no "clear/clean" language, no PII, no document images.

**Manual review queue** (internal)
- Filters: status, vertical, state, type, legacy-hash-only.
- Row: holder, type, required rule, age, current status, snapshot availability.
- Detail: holder/tenant context, requirement, checklist by type, source URL,
  snapshot preview (private), result form (status, expiry, method, notes), audit
  timeline.
- Actions: approve to `VERIFIED`, reject, revoke, request more info (`PENDING`).
- Role-gated server-side; non-reviewers see an "authorized reviewers only" state.

**Copy rules**
- Status labels: Not verified, In review, Verified, Expired, Revoked, Rejected.
- Never "background clear", "clean", "fully verified" for a person.
- Insurance: "Certificate of insurance reviewed" with carrier/expiry, not
  "insured".
- Identity: "Identity document checked" with date, not "identity confirmed"
  unless a provider with that assurance is integrated.

---

## 13. Tests (required for Slice 1)

Eligibility:
1. Expired COI/license blocks eligibility with an `EXPIRED` reason.
2. Revoked evidence blocks.
3. Pending evidence blocks.
4. A state that does not require a repair licence does not block auto_repair.
5. home_services enforces contractor/state licence and trade licence requirements.
6. Legacy hash-only supplier is not eligible and appears as `LEGACY_HASH_ONLY`.
7. Missing rule configuration fails closed (`RULES_MISSING`).

Audit/visibility:
8. Every status/method/reviewer change appends an audit row; no update/delete
   surface exists.
9. Public summary excludes identifiers, snapshots, hashes, reviewer identity,
   internal notes, and fraud flags; contains no "background clear"/"clean".
10. No-record wording includes sources and date and is not a clearance claim.

Roles/tenancy:
11. `BUSINESS_OWNER` cannot approve/revoke (403); `OPERATOR`/`ADMIN` can.
12. Cross-tenant holder access returns 404.
13. Reviewer-only mutation is enforced server-side, not just by route UI.

Sources:
14. CourtListener/OSINT record alone cannot set `IDENTITY_DOCUMENT` to `VERIFIED`
    and cannot deny on a no-record result.

Gate:
15. `verifiedSupply` uses the evaluator: a shop with hashes but no evidence is
    not `kybVerified`; a shop with valid required evidence is.

---

## 14. Follow-ups (not Slice 1)

- Dedicated `VERIFIER` role and separation from payment operations.
- Provider integrations (identity/KYB) with their own evidence methods and
  revocation webhooks.
- DB trigger/trusted-update pattern for hard append-only audit.
- Expiry job (cron) that writes `EXPIRED` and notifies holders; lazy evaluation
  already works without it.
- State licence requirement dataset maintained by ops, with provenance and
  last-checked dates.
- Per-state trade-license mapping by service category.
- Optional provider-sourced sanctions/debarment screening with consent and FCRA
  review before any use in an individual decision.