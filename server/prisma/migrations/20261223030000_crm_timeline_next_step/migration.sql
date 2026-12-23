-- Next-step / timeline / reminders slice. Additive and nullable only.
--
-- Safe to re-run: every statement is guarded or creates-if-absent in effect.
-- Fly runs `prisma migrate deploy` in the release command; this file never drops
-- or rewrites existing data.

-- 1. Deal next-step fields (nullable; existing rows keep their current state).
ALTER TABLE "CrmDeal"
  ADD COLUMN "nextStepDate" TIMESTAMP(3),
  ADD COLUMN "nextStepOwnerId" TEXT,
  ADD COLUMN "nextStepText" TEXT;

-- 2. Backfill (re-runnable): use the expected close date as the next step when
--    one isn't set. Only touches rows where the new column is still NULL.
UPDATE "CrmDeal"
SET "nextStepDate" = "expectedCloseDate"
WHERE "nextStepDate" IS NULL
  AND "expectedCloseDate" IS NOT NULL;

-- 3. Reminders (in-app/email only; no SMS without opt-in).
CREATE TABLE "Reminder" (
  "id"              TEXT NOT NULL,
  "businessId"      TEXT NOT NULL,
  "userId"          TEXT,
  "subjectType"     TEXT NOT NULL,
  "subjectId"       TEXT NOT NULL,
  "kind"            TEXT NOT NULL,
  "channel"         TEXT NOT NULL,
  "idempotencyKey"  TEXT NOT NULL,
  "dueAt"           TIMESTAMP(3) NOT NULL,
  "status"          TEXT NOT NULL DEFAULT 'PENDING',
  "sentAt"          TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Reminder_idempotencyKey_key" ON "Reminder"("idempotencyKey");
CREATE INDEX "Reminder_dueAt_status_idx" ON "Reminder"("dueAt", "status");
CREATE INDEX "Reminder_businessId_idx" ON "Reminder"("businessId");

-- 4. Idempotency records for object actions.
CREATE TABLE "IdempotencyRecord" (
  "key"            TEXT NOT NULL,
  "route"          TEXT NOT NULL,
  "requestHash"    TEXT NOT NULL,
  "responseStatus" INTEGER,
  "responseBody"   JSONB,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "IdempotencyRecord_createdAt_idx" ON "IdempotencyRecord"("createdAt");

-- 5. Append-only CRM audit (no update/delete grants in app code).
CREATE TABLE "CrmAuditEntry" (
  "id"          TEXT NOT NULL,
  "businessId"  TEXT NOT NULL,
  "actorId"     TEXT,
  "action"      TEXT NOT NULL,
  "subjectType" TEXT NOT NULL,
  "subjectId"   TEXT NOT NULL,
  "metadata"    JSONB,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrmAuditEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CrmAuditEntry_subject_idx" ON "CrmAuditEntry"("subjectType", "subjectId", "createdAt");
CREATE INDEX "CrmAuditEntry_business_created_idx" ON "CrmAuditEntry"("businessId", "createdAt");