-- AlterTable
ALTER TABLE "OfframpIntent" ALTER COLUMN "status" SET DEFAULT 'PENDING_ESCROW_LOCK';

-- CreateIndex
CREATE UNIQUE INDEX "Booking_paymentRef_key" ON "Booking"("paymentRef");

-- CreateIndex
CREATE UNIQUE INDEX "CryptoPayment_txSignature_key" ON "CryptoPayment"("txSignature");

-- CreateIndex
CREATE UNIQUE INDEX "OfframpIntent_lockedTxHash_key" ON "OfframpIntent"("lockedTxHash");

-- CreateIndex
CREATE UNIQUE INDEX "PaidProof_arweaveTxId_key" ON "PaidProof"("arweaveTxId");

-- CreateIndex
CREATE UNIQUE INDEX "UniversalEscrow_txHash_key" ON "UniversalEscrow"("txHash");

