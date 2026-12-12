-- CreateTable
CREATE TABLE "AgentReceipt" (
    "id" TEXT NOT NULL,
    "agentId" TEXT,
    "agentKeyId" TEXT,
    "userId" TEXT,
    "tool" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "prev" TEXT,
    "digest" TEXT NOT NULL,
    "receipt" JSONB NOT NULL,
    "merkleRoot" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentReceipt_agentId_createdAt_idx" ON "AgentReceipt"("agentId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentReceipt_tool_idx" ON "AgentReceipt"("tool");

-- CreateIndex
CREATE INDEX "AgentReceipt_decision_idx" ON "AgentReceipt"("decision");

