-- Idempotent, schema-isolated sync migration (safe in both public & migration_check schemas)
ALTER TYPE "BusinessCategory" ADD VALUE IF NOT EXISTS 'AUTO_REPAIR';

DROP INDEX IF EXISTS "FeeAssessment_feeRateSource_idx";
DROP INDEX IF EXISTS "MerchantFeeStatement_feeRateSource_idx";

CREATE INDEX IF NOT EXISTS "Booking_businessId_status_idx" ON "Booking"("businessId", "status");
CREATE INDEX IF NOT EXISTS "Booking_clientId_idx" ON "Booking"("clientId");
CREATE INDEX IF NOT EXISTS "Escrow_businessId_status_idx" ON "Escrow"("businessId", "status");
CREATE INDEX IF NOT EXISTS "Escrow_payerId_createdAt_idx" ON "Escrow"("payerId", "createdAt");
CREATE INDEX IF NOT EXISTS "Invoice_businessId_status_paidAt_idx" ON "Invoice"("businessId", "status", "paidAt");
CREATE INDEX IF NOT EXISTS "Invoice_businessId_createdAt_idx" ON "Invoice"("businessId", "createdAt");

DROP INDEX IF EXISTS "MerchantFeeStatement_squareInvoiceId_key";
CREATE UNIQUE INDEX "MerchantFeeStatement_squareInvoiceId_key" ON "MerchantFeeStatement"("squareInvoiceId");

CREATE INDEX IF NOT EXISTS "MerchantFeeStatement_businessId_status_idx" ON "MerchantFeeStatement"("businessId", "status");
CREATE INDEX IF NOT EXISTS "MerchantFeeStatement_periodStart_periodEnd_idx" ON "MerchantFeeStatement"("periodStart", "periodEnd");
CREATE INDEX IF NOT EXISTS "crm_clients_serviceBusinessId_idx" ON "crm_clients"("serviceBusinessId");
CREATE INDEX IF NOT EXISTS "crm_expenses_serviceBusinessId_idx" ON "crm_expenses"("serviceBusinessId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'FeeAssessment_statementId_fkey'
  ) THEN
    ALTER TABLE "FeeAssessment"
      ADD CONSTRAINT "FeeAssessment_statementId_fkey"
      FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'MerchantFeeStatement_businessId_fkey'
  ) THEN
    ALTER TABLE "MerchantFeeStatement"
      ADD CONSTRAINT "MerchantFeeStatement_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'MerchantFeeLineItem_statementId_fkey'
  ) THEN
    ALTER TABLE "MerchantFeeLineItem"
      ADD CONSTRAINT "MerchantFeeLineItem_statementId_fkey"
      FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'MerchantFeeLineItem_feeAssessmentId_fkey'
  ) THEN
    ALTER TABLE "MerchantFeeLineItem"
      ADD CONSTRAINT "MerchantFeeLineItem_feeAssessmentId_fkey"
      FOREIGN KEY ("feeAssessmentId") REFERENCES "FeeAssessment"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema()
      AND c.relname = 'MerchantFeeStatement_businessId_periodStart_periodEnd_currency_'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema()
      AND c.relname = 'MerchantFeeStatement_businessId_periodStart_periodEnd_curre_key'
  ) THEN
    ALTER INDEX "MerchantFeeStatement_businessId_periodStart_periodEnd_currency_"
      RENAME TO "MerchantFeeStatement_businessId_periodStart_periodEnd_curre_key";
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema()
      AND c.relname = 'WebhookOutboxEvent_subject_subjectId_idx'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema()
      AND c.relname = 'WebhookOutboxEvent_subjectType_subjectId_idx'
  ) THEN
    ALTER INDEX "WebhookOutboxEvent_subject_subjectId_idx"
      RENAME TO "WebhookOutboxEvent_subjectType_subjectId_idx";
  END IF;
END $$;
