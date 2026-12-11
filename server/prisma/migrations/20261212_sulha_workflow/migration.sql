-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN     "appealedFromId" TEXT,
ADD COLUMN     "resolutionBps" INTEGER,
ADD COLUMN     "resolutionHash" TEXT,
ADD COLUMN     "resolutionReceipt" JSONB,
ADD COLUMN     "sulhaState" TEXT NOT NULL DEFAULT 'OPEN';

-- CreateTable
CREATE TABLE "SulhaVote" (
    "id" TEXT NOT NULL,
    "disputeId" TEXT NOT NULL,
    "arbiterId" TEXT NOT NULL,
    "voteForId" TEXT NOT NULL,
    "businessBps" INTEGER NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SulhaVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SulhaVote_disputeId_idx" ON "SulhaVote"("disputeId");

-- CreateIndex
CREATE UNIQUE INDEX "SulhaVote_disputeId_arbiterId_key" ON "SulhaVote"("disputeId", "arbiterId");

-- CreateIndex
CREATE INDEX "Dispute_sulhaState_idx" ON "Dispute"("sulhaState");

-- AddForeignKey
ALTER TABLE "SulhaVote" ADD CONSTRAINT "SulhaVote_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

