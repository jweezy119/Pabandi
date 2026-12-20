-- AlterEnum
ALTER TYPE "BusinessCategory" ADD VALUE 'AUTO_REPAIR';

-- DropIndex
DROP INDEX IF EXISTS "FeeAssessment_feeRateSource_idx";

-- DropIndex
DROP INDEX IF EXISTS "MerchantFeeStatement_feeRateSource_idx";

-- CreateIndex
DROP INDEX IF EXISTS "Booking_businessId_status_idx";
CREATE INDEX "Booking_businessId_status_idx" ON "Booking"("businessId", "status");

-- CreateIndex
DROP INDEX IF EXISTS "Booking_clientId_idx";
CREATE INDEX "Booking_clientId_idx" ON "Booking"("clientId");

-- CreateIndex
DROP INDEX IF EXISTS "Escrow_businessId_status_idx";
CREATE INDEX "Escrow_businessId_status_idx" ON "Escrow"("businessId", "status");

-- CreateIndex
DROP INDEX IF EXISTS "Escrow_payerId_createdAt_idx";
CREATE INDEX "Escrow_payerId_createdAt_idx" ON "Escrow"("payerId", "createdAt");

-- CreateIndex
DROP INDEX IF EXISTS "Invoice_businessId_status_paidAt_idx";
CREATE INDEX "Invoice_businessId_status_paidAt_idx" ON "Invoice"("businessId", "status", "paidAt");

-- CreateIndex
DROP INDEX IF EXISTS "Invoice_businessId_createdAt_idx";
CREATE INDEX "Invoice_businessId_createdAt_idx" ON "Invoice"("businessId", "createdAt");

-- CreateIndex
DROP INDEX IF EXISTS "MerchantFeeStatement_squareInvoiceId_key";
CREATE UNIQUE INDEX "MerchantFeeStatement_squareInvoiceId_key" ON "MerchantFeeStatement"("squareInvoiceId");

-- CreateIndex
DROP INDEX IF EXISTS "MerchantFeeStatement_businessId_status_idx";
CREATE INDEX "MerchantFeeStatement_businessId_status_idx" ON "MerchantFeeStatement"("businessId", "status");

-- CreateIndex
DROP INDEX IF EXISTS "MerchantFeeStatement_periodStart_periodEnd_idx";
CREATE INDEX "MerchantFeeStatement_periodStart_periodEnd_idx" ON "MerchantFeeStatement"("periodStart", "periodEnd");

-- CreateIndex
DROP INDEX IF EXISTS "crm_clients_serviceBusinessId_idx";
CREATE INDEX "crm_clients_serviceBusinessId_idx" ON "crm_clients"("serviceBusinessId");

-- CreateIndex
DROP INDEX IF EXISTS "crm_expenses_serviceBusinessId_idx";
CREATE INDEX "crm_expenses_serviceBusinessId_idx" ON "crm_expenses"("serviceBusinessId");

-- AddForeignKey
ALTER TABLE "FeeAssessment" ADD CONSTRAINT "FeeAssessment_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantFeeStatement" ADD CONSTRAINT "MerchantFeeStatement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantFeeLineItem" ADD CONSTRAINT "MerchantFeeLineItem_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "MerchantFeeStatement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantFeeLineItem" ADD CONSTRAINT "MerchantFeeLineItem_feeAssessmentId_fkey" FOREIGN KEY ("feeAssessmentId") REFERENCES "FeeAssessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "MerchantFeeStatement_businessId_periodStart_periodEnd_currency_" RENAME TO "MerchantFeeStatement_businessId_periodStart_periodEnd_curre_key";

-- RenameIndex
ALTER INDEX "WebhookOutboxEvent_subject_subjectId_idx" RENAME TO "WebhookOutboxEvent_subjectType_subjectId_idx";
