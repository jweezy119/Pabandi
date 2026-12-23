# Contact OS — Next Slice (draft, not for merge/deploy)

Draft plan for the per-record timeline + next-step/pipeline + object-actions slice.
This document is the guardrail set for the PR; implementation has not started.

## 1. Schema / migrations
- Additive and nullable only. No destructive changes, no renames, no backfills that drop data.
- New columns: `Deal.nextStepDate`, `Deal.nextStepOwnerId`, `Deal.stage` (add enum/value rather than rewriting existing values), timeline tables, reminder tables, action idempotency keys.
- Safe backfill for pipeline stage and next-step fields: default existing deals to the current stage, derive next-step from the latest activity/quote where available, in batches, idempotent and re-runnable.
- Fly runs `prisma migrate deploy` in the release command; the migration must be safe on the production schema. `/health` `schema.ok` must remain `true` after deploy (checked in CI and post-deploy).

## 2. Unified timeline
- Tenant-scoped and role-scoped: technicians see only assigned work; owners/coordinators see business scope. Enforce in the query layer, not the component.
- Derived from existing activity, job, deal, invoice, and audit sources — no new write path for history.
- No raw IP, private notes, wallet, Solana, PDA, or escrow jargon on daily CRM screens. `escrow-ui-invisible` tests must stay green; Trust/escrow detail stays behind the Money/Trust surface.

## 3. Next step / owner / due date
- On Client, Company, Deal, WorkOrder, and Task.
- Reminders: in-app first, then email. No auto-SMS without Twilio/A2P opt-in.
- Idempotent reminder job with a dedupe key; no duplicate reminders; no request-path blocking (queue/background only).

## 4. Pipeline stages
- Explicit allowed transitions and validation server-side; invalid moves return 409/422 with a clear message.
- Tests for every allowed/forbidden transition and for legacy data backfill.

## 5. Object actions: Log call → Book → Quote → Invoice
- Reuse existing services; tenant + role checks on every action.
- Idempotency keys on client requests; append-only audit entries.
- Clear 409/validation errors; no partial side effects.

## 6. Tests
- Timeline ordering/filtering, cross-tenant denial, role filtering, reminder idempotency, stage validation, action idempotency, migration backfill.
- Existing `escrow-ui-invisible` and privacy tests must remain green.

## 7. Reporting / stop condition
- Report files, migrations, and test results when ready. Stop before merge/deploy; the PR stays a draft until the user confirms.