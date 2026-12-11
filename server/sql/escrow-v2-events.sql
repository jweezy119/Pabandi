-- Additive table for the escrow v2 event indexer.
-- Kept as SQL as well as a Prisma model because production has no migration
-- history; this file is what is applied to an existing database.
CREATE TABLE IF NOT EXISTS "EscrowV2Event" (
    "id" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "escrow" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "slot" BIGINT,
    "blockTime" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EscrowV2Event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "EscrowV2Event_escrow_idx" ON "EscrowV2Event"("escrow");
CREATE INDEX IF NOT EXISTS "EscrowV2Event_name_idx" ON "EscrowV2Event"("name");
CREATE INDEX IF NOT EXISTS "EscrowV2Event_signature_idx" ON "EscrowV2Event"("signature");
