-- Square refunds need a durable ledger separate from Payment.refundAmount.
-- A refund can arrive before the payment row is visible, be partial, or be
-- fully refunded while the underlying off-ramp already settled (manual
-- recovery). The SquareRefund row is the idempotency key and the audit trail
-- for those states; Payment remains the customer-facing balance.
CREATE TABLE IF NOT EXISTS "SquareRefund" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "bookingId" TEXT,
  "escrowId" TEXT,
  "universalEscrowRef" TEXT,
  "offrampIntentId" TEXT,
  "squareRefundId" TEXT,
  "idempotencyKey" TEXT,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "squareStatus" TEXT,
  "offrampStatus" TEXT,
  "manualReview" BOOLEAN NOT NULL DEFAULT false,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SquareRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SquareRefund_squareRefundId_key"
  ON "SquareRefund"("squareRefundId");
CREATE UNIQUE INDEX IF NOT EXISTS "SquareRefund_idempotencyKey_key"
  ON "SquareRefund"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "SquareRefund_paymentId_idx"
  ON "SquareRefund"("paymentId");
CREATE INDEX IF NOT EXISTS "SquareRefund_invoiceId_idx"
  ON "SquareRefund"("invoiceId");
CREATE INDEX IF NOT EXISTS "SquareRefund_bookingId_idx"
  ON "SquareRefund"("bookingId");
CREATE INDEX IF NOT EXISTS "SquareRefund_offrampIntentId_idx"
  ON "SquareRefund"("offrampIntentId");
CREATE INDEX IF NOT EXISTS "SquareRefund_status_idx"
  ON "SquareRefund"("status");