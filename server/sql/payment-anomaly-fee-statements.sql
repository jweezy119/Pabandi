-- P0 payment-correctness foundation: payment anomalies, webhook outbox,
-- merchant fee statements/line items, fee settlement policy, and the dedicated
-- invoice total columns.
--
-- WHY THIS IS RAW SQL AND NOT A PRISMA MIGRATION ALONE
-- Production does not run `prisma migrate deploy` for every table. The Fly
-- release command does, but the runtime bootstrap and the deploy hook also run
-- server/sql/*.sql (and the Render pre-deploy hook does). A table that exists
-- only in a migration folder is a table that does not exist in production.
-- This file is idempotent and safe to run on every boot and every deploy.
--
-- Additive only: no DROP, no destructive ALTER, no NOT NULL added to existing
-- rows. Existing invoices keep their notes envelope; new writes populate the
-- dedicated columns and the old readers still work.

-- ── PaymentAnomaly ──────────────────────────────────────────────────────────
-- One row per distinct business problem. The unique triple is the idempotency
-- key: a redelivered Square webhook cannot create a second anomaly, and a
-- retry after a transient failure can upsert the same row instead of piling up.
CREATE TABLE IF NOT EXISTS "PaymentAnomaly" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "externalId" TEXT NOT NULL,
  "localEntityId" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'HIGH',
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "payload" JSONB,
  "metadata" JSONB,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolution" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PaymentAnomaly_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentAnomaly_type_externalId_localEntityId_key"
  ON "PaymentAnomaly" ("type", "externalId", "localEntityId");
CREATE INDEX IF NOT EXISTS "PaymentAnomaly_severity_status_idx"
  ON "PaymentAnomaly" ("severity", "status");
CREATE INDEX IF NOT EXISTS "PaymentAnomaly_type_createdAt_idx"
  ON "PaymentAnomaly" ("type", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentAnomaly_localEntityId_idx"
  ON "PaymentAnomaly" ("localEntityId");

-- ── WebhookOutboxEvent ──────────────────────────────────────────────────────
-- Alerts are external side effects. Writing them in the same transaction as
-- the anomaly means a crash between commit and send cannot lose the alert; a
-- dispatcher can retry from this table without re-creating the anomaly.
CREATE TABLE IF NOT EXISTS "WebhookOutboxEvent" (
  "id" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "subjectType" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'HIGH',
  "payload" JSONB,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "nextAttemptAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "WebhookOutboxEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WebhookOutboxEvent_dedupeKey_key"
  ON "WebhookOutboxEvent" ("dedupeKey");
CREATE INDEX IF NOT EXISTS "WebhookOutboxEvent_status_nextAttemptAt_idx"
  ON "WebhookOutboxEvent" ("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "WebhookOutboxEvent_subject_subjectId_idx"
  ON "WebhookOutboxEvent" ("subjectType", "subjectId");

-- ── MerchantFeeStatement / MerchantFeeLineItem ───────────────────────────────
-- The statement is the immutable billed period; line items snapshot the fee
-- assessment (rate, tier, category, source) so a later schedule change cannot
-- rewrite history. The composite unique index is the generation idempotency
-- key: one statement per merchant/period/currency.
--
-- These two tables are also created here (IF NOT EXISTS) so this file is
-- self-contained on a database that has not run fee-tables.sql. When the older
-- file has already created them, the ALTERs below add any missing columns and
-- the CREATEs are no-ops.
CREATE TABLE IF NOT EXISTS "FeeAssessment" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "chargeCents" INTEGER NOT NULL,
  "feeCents" INTEGER NOT NULL,
  "processingCents" INTEGER NOT NULL,
  "marginCents" INTEGER NOT NULL,
  "rateBps" INTEGER NOT NULL,
  "tier" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "status" TEXT NOT NULL DEFAULT 'accrued',
  "breakdown" JSONB,
  "feeRateSource" TEXT NOT NULL DEFAULT 'ASSESSED',
  "idempotencyKey" TEXT NOT NULL,
  "billedAt" TIMESTAMP(3),
  "statementId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "FeeAssessment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FeeAssessment_idempotencyKey_key"
  ON "FeeAssessment" ("idempotencyKey");
CREATE INDEX IF NOT EXISTS "FeeAssessment_businessId_status_idx"
  ON "FeeAssessment" ("businessId", "status");
CREATE INDEX IF NOT EXISTS "FeeAssessment_sourceType_sourceId_idx"
  ON "FeeAssessment" ("sourceType", "sourceId");
CREATE INDEX IF NOT EXISTS "FeeAssessment_createdAt_idx"
  ON "FeeAssessment" ("createdAt");

DO $$ BEGIN
  IF to_regclass('public.Business') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FeeAssessment_businessId_fkey')
  THEN
    ALTER TABLE "FeeAssessment"
      ADD CONSTRAINT "FeeAssessment_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "MerchantFeeStatement" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "totalCents" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "dueAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "paymentLink" TEXT,
  "squareInvoiceId" TEXT,
  "sentAt" TIMESTAMP(3),
  "feeRateSource" TEXT,
  "policySnapshot" JSONB,
  "metadata" JSONB,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MerchantFeeStatement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MerchantFeeStatement_number_key"
  ON "MerchantFeeStatement" ("number");
CREATE UNIQUE INDEX IF NOT EXISTS "MerchantFeeStatement_squareInvoiceId_key"
  ON "MerchantFeeStatement" ("squareInvoiceId") WHERE "squareInvoiceId" IS NOT NULL;

ALTER TABLE "MerchantFeeStatement"
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE "MerchantFeeStatement"
  ADD COLUMN IF NOT EXISTS "feeRateSource" TEXT;
ALTER TABLE "MerchantFeeStatement"
  ADD COLUMN IF NOT EXISTS "policySnapshot" JSONB;
ALTER TABLE "MerchantFeeStatement"
  ADD COLUMN IF NOT EXISTS "metadata" JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS "MerchantFeeStatement_businessId_periodStart_periodEnd_currency_key"
  ON "MerchantFeeStatement" ("businessId", "periodStart", "periodEnd", "currency");
CREATE INDEX IF NOT EXISTS "MerchantFeeStatement_feeRateSource_idx"
  ON "MerchantFeeStatement" ("feeRateSource");

CREATE TABLE IF NOT EXISTS "MerchantFeeLineItem" (
  "id" TEXT NOT NULL,
  "statementId" TEXT NOT NULL,
  "feeAssessmentId" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'FEE',
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "description" TEXT,
  "chargeCents" INTEGER NOT NULL DEFAULT 0,
  "feeCents" INTEGER NOT NULL,
  "rateBps" INTEGER,
  "tier" TEXT,
  "category" TEXT,
  "feeRateSource" TEXT,
  "feeRateSnapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MerchantFeeLineItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MerchantFeeLineItem_feeAssessmentId_key"
  ON "MerchantFeeLineItem" ("feeAssessmentId");
CREATE INDEX IF NOT EXISTS "MerchantFeeLineItem_statementId_idx"
  ON "MerchantFeeLineItem" ("statementId");
CREATE INDEX IF NOT EXISTS "MerchantFeeLineItem_sourceType_sourceId_idx"
  ON "MerchantFeeLineItem" ("sourceType", "sourceId");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MerchantFeeLineItem_statementId_fkey'
  ) THEN
    ALTER TABLE "MerchantFeeLineItem"
      ADD CONSTRAINT "MerchantFeeLineItem_statementId_fkey"
      FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MerchantFeeLineItem_feeAssessmentId_fkey'
  ) THEN
    ALTER TABLE "MerchantFeeLineItem"
      ADD CONSTRAINT "MerchantFeeLineItem_feeAssessmentId_fkey"
      FOREIGN KEY ("feeAssessmentId") REFERENCES "FeeAssessment"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- The existing FeeAssessment.statementId must point at the new relation; the
-- Prisma model and the raw SQL agree on the column name. This is a no-op when
-- the constraint already exists.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FeeAssessment_statementId_fkey'
  ) THEN
    ALTER TABLE "FeeAssessment"
      ADD CONSTRAINT "FeeAssessment_statementId_fkey"
      FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- ── FeeAssessment.feeRateSource ─────────────────────────────────────────────
-- ASSESSED = quoteFee produced it. FALLBACK_3PCT = assessment was unavailable
-- and the settlement used the documented 3% fallback. TRUE_UP = an adjustment
-- that corrects a fallback. The statement must preserve which one it used.
ALTER TABLE "FeeAssessment"
  ADD COLUMN IF NOT EXISTS "feeRateSource" TEXT NOT NULL DEFAULT 'ASSESSED';
CREATE INDEX IF NOT EXISTS "FeeAssessment_feeRateSource_idx"
  ON "FeeAssessment" ("feeRateSource");

-- ── FeeSettlementPolicy ─────────────────────────────────────────────────────
-- Auditable, per-business/currency conditional settlement policy. Modes:
-- HOLD (do not create the off-ramp), NET (reduce the payout by outstanding
-- fees), BLOCK (refuse the payout and alert). Threshold 0 means any outstanding
-- fee triggers the mode.
CREATE TABLE IF NOT EXISTS "FeeSettlementPolicy" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "mode" TEXT NOT NULL DEFAULT 'HOLD',
  "thresholdCents" INTEGER NOT NULL DEFAULT 0,
  "updatedBy" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "FeeSettlementPolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FeeSettlementPolicy_businessId_currency_key"
  ON "FeeSettlementPolicy" ("businessId", "currency");
CREATE INDEX IF NOT EXISTS "FeeSettlementPolicy_businessId_idx"
  ON "FeeSettlementPolicy" ("businessId");

DO $$ BEGIN
  IF to_regclass('public.Business') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FeeSettlementPolicy_businessId_fkey')
  THEN
    ALTER TABLE "FeeSettlementPolicy"
      ADD CONSTRAINT "FeeSettlementPolicy_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ── Invoice dedicated total columns ─────────────────────────────────────────
-- Additive/nullable. New invoice writes populate these; old rows are read from
-- the notes envelope by the settlement helper until they are updated.
--
-- The CREATE is here so this file is self-contained on a database that has not
-- run the main schema; when Invoice already exists it is a no-op and the
-- ALTERs below add only the new columns.
CREATE TABLE IF NOT EXISTS "Invoice" (
  "id" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "dateIssued" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dateDue" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "lineItems" JSONB NOT NULL,
  "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "grandTotal" DOUBLE PRECISION,
  "taxAmount" DOUBLE PRECISION,
  "taxPercent" DOUBLE PRECISION,
  "depositAmount" DOUBLE PRECISION,
  "depositPercent" DOUBLE PRECISION,
  "notes" TEXT,
  "sentAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "paymentLink" TEXT,
  "transactionHash" TEXT,
  "clientPassportId" TEXT,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_number_key"
  ON "Invoice" ("number");
CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_transactionHash_key"
  ON "Invoice" ("transactionHash") WHERE "transactionHash" IS NOT NULL;

ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "grandTotal" DOUBLE PRECISION;
ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "taxAmount" DOUBLE PRECISION;
ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "taxPercent" DOUBLE PRECISION;
ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "depositAmount" DOUBLE PRECISION;
ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "depositPercent" DOUBLE PRECISION;

-- Backfill from the notes envelope where the dedicated columns are still null.
-- Plain-text legacy notes are skipped by the per-row exception; they remain
-- detectable and are never silently priced at subtotal when they are taxed.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT id, notes, "grandTotal", "taxAmount", "taxPercent", "depositAmount", "depositPercent"
    FROM "Invoice"
  LOOP
    CONTINUE WHEN r."grandTotal" IS NOT NULL
      AND r."taxAmount" IS NOT NULL
      AND r."taxPercent" IS NOT NULL
      AND r."depositAmount" IS NOT NULL
      AND r."depositPercent" IS NOT NULL;
    BEGIN
      UPDATE "Invoice"
      SET
        "grandTotal" = COALESCE(
          r."grandTotal",
          NULLIF((r.notes::jsonb #>> '{metadata,grandTotal}'), '')::double precision
        ),
        "taxAmount" = COALESCE(
          r."taxAmount",
          NULLIF((r.notes::jsonb #>> '{metadata,taxAmount}'), '')::double precision
        ),
        "taxPercent" = COALESCE(
          r."taxPercent",
          NULLIF((r.notes::jsonb #>> '{metadata,taxPercent}'), '')::double precision
        ),
        "depositAmount" = COALESCE(
          r."depositAmount",
          NULLIF((r.notes::jsonb #>> '{metadata,depositAmount}'), '')::double precision
        ),
        "depositPercent" = COALESCE(
          r."depositPercent",
          NULLIF((r.notes::jsonb #>> '{metadata,depositPercent}'), '')::double precision
        )
      WHERE id = r.id;
    EXCEPTION WHEN OTHERS THEN
      -- Legacy plain-text or malformed notes: leave the dedicated columns null
      -- and let the settlement helper treat it as a legacy taxed invoice if the
      -- notes metadata indicates tax/deposit. Never infer a subtotal here.
      NULL;
    END;
  END LOOP;
END $$;