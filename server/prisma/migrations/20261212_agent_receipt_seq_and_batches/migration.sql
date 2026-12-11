ALTER TABLE "AgentReceipt" ADD COLUMN     "seq" BIGSERIAL NOT NULL;

CREATE TABLE "AgentReceiptBatch" (
    "id" TEXT NOT NULL,
    "root" TEXT NOT NULL,
    "leafCount" INTEGER NOT NULL,
    "agentKeyId" TEXT,
    "txSignature" TEXT,
    "cluster" TEXT,
    "anchoredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentReceiptBatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgentReceiptBatch_root_key" ON "AgentReceiptBatch"("root");
CREATE INDEX "AgentReceiptBatch_agentKeyId_createdAt_idx" ON "AgentReceiptBatch"("agentKeyId", "createdAt");
CREATE UNIQUE INDEX "AgentReceipt_seq_key" ON "AgentReceipt"("seq");
