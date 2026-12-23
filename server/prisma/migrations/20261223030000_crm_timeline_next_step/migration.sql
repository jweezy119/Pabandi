-- Next-step / timeline / reminders slice. Additive and nullable only.
--
-- Safe to re-run: every ADD/CREATE is guarded, and the backfill only touches
-- rows whose nextStepDate is still NULL. Fly/CI run `prisma migrate deploy`;
-- production uses server/sql/crm-timeline-next-step.sql (see SQL_FILES), which
-- carries the same DDL in idempotent form.

-- 1. Deal next-step fields (nullable).
ALTER TABLE "CrmDeal" ADD COLUMN IF NOT EXISTS "nextStepDate" TIMESTAMP(3);
ALTER TABLE "CrmDeal" ADD COLUMN IF NOT EXISTS "nextStepOwnerId" TEXT;
ALTER TABLE "CrmDeal" ADD COLUMN IF NOT EXISTS "nextStepText" TEXT;

-- 2. Backfill (re-runnable), guarded on the source column existing.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'CrmDeal'
      AND column_name = 'expectedCloseDate'
  ) THEN
    UPDATE "CrmDeal"
    SET "nextStepDate" = "expectedCloseDate"
    WHERE "nextStepDate" IS NULL
      AND "expectedCloseDate" IS NOT NULL;
  ELSE
    RAISE NOTICE 'CrmDeal.expectedCloseDate missing; skipping next-step backfill';
  END IF;
END $$;

-- 3. Reminders (in-app/email only; no SMS without opt-in).
CREATE TABLE IF NOT EXISTS "Reminder" (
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

CREATE UNIQUE INDEX IF NOT EXISTS "Reminder_idempotencyKey_key" ON "Reminder"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "Reminder_dueAt_status_idx" ON "Reminder"("dueAt", "status");
CREATE INDEX IF NOT EXISTS "Reminder_businessId_idx" ON "Reminder"("businessId");
CREATE INDEX IF NOT EXISTS "Reminder_businessId_dueAt_idx" ON "Reminder"("businessId", "dueAt");

-- 4. Idempotency records, scoped to a tenant + route + key.
CREATE TABLE IF NOT EXISTS "IdempotencyRecord" (
  "id"              TEXT NOT NULL,
  "businessId"      TEXT NOT NULL,
  "route"           TEXT NOT NULL,
  "key"             TEXT NOT NULL,
  "requestHash"     TEXT NOT NULL,
  "responseStatus"  INTEGER,
  "responseBody"    JSONB,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "IdempotencyRecord_businessId_route_key_key"
  ON "IdempotencyRecord"("businessId", "route", "key");
CREATE INDEX IF NOT EXISTS "IdempotencyRecord_createdAt_idx" ON "IdempotencyRecord"("createdAt");

-- 5. Next step per subject (client/company/deal/workOrder/task).
CREATE TABLE IF NOT EXISTS "NextStep" (
  "id"           TEXT NOT NULL,
  "businessId"   TEXT NOT NULL,
  "subjectType"  TEXT NOT NULL,
  "subjectId"    TEXT NOT NULL,
  "text"         TEXT,
  "ownerId"      TEXT,
  "dueAt"        TIMESTAMP(3) NOT NULL,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NextStep_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NextStep_businessId_subjectType_subjectId_key"
  ON "NextStep"("businessId", "subjectType", "subjectId");
CREATE INDEX IF NOT EXISTS "NextStep_businessId_dueAt_idx" ON "NextStep"("businessId", "dueAt");

-- 6. Append-only CRM audit.
CREATE TABLE IF NOT EXISTS "CrmAuditEntry" (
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

CREATE INDEX IF NOT EXISTS "CrmAuditEntry_subjectType_subjectId_createdAt_idx"
  ON "CrmAuditEntry"("subjectType", "subjectId", "createdAt");
CREATE INDEX IF NOT EXISTS "CrmAuditEntry_businessId_createdAt_idx"
  ON "CrmAuditEntry"("businessId", "createdAt");