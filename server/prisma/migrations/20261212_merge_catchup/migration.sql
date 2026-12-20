-- AlterTable
ALTER TABLE "OfframpIntent" ALTER COLUMN "status" SET DEFAULT 'PENDING_ESCROW_LOCK';

-- CreateIndex
CREATE UNIQUE INDEX "Booking_paymentRef_key" ON "Booking"("paymentRef");

-- CreateIndex
CREATE UNIQUE INDEX "CryptoPayment_txSignature_key" ON "CryptoPayment"("txSignature");

-- CreateIndex
CREATE UNIQUE INDEX "OfframpIntent_lockedTxHash_key" ON "OfframpIntent"("lockedTxHash");

-- The WIP catch-up migration that follows adds these columns, but the merge
-- indexes arweaveTxId and must run first. Create them here (idempotent) so a
-- clean database does not fail with column "arweaveTxId" does not exist.
ALTER TABLE "PaidProof" ADD COLUMN IF NOT EXISTS "arweaveTxId" TEXT;
ALTER TABLE "PaidProof" ADD COLUMN IF NOT EXISTS "proofHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "PaidProof_arweaveTxId_key" ON "PaidProof"("arweaveTxId");

-- CreateIndex
CREATE UNIQUE INDEX "UniversalEscrow_txHash_key" ON "UniversalEscrow"("txHash");

