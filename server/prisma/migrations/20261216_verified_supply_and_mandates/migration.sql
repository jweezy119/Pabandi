-- Add AUTO_REPAIR to BusinessCategory enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'BusinessCategory' AND e.enumlabel = 'AUTO_REPAIR'
  ) THEN
    ALTER TYPE "BusinessCategory" ADD VALUE 'AUTO_REPAIR';
  END IF;
END$$;

-- Extend Business model with Verified Supplier Registry fields
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "licenseOrRegHash" TEXT,
  ADD COLUMN IF NOT EXISTS "insuranceProofHash" TEXT,
  ADD COLUMN IF NOT EXISTS "bayCapacity" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS "fairPricePolicy" TEXT NOT NULL DEFAULT 'FAIR_PRICE_GUARDRAIL_V1',
  ADD COLUMN IF NOT EXISTS "settledEscrowCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "disputeRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0;

-- Create AgentMandate table for atomic agent spend caps and shop allowlists
CREATE TABLE IF NOT EXISTS "AgentMandate" (
  "id" TEXT NOT NULL,
  "agentKeyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "maxTotalUsd" DOUBLE PRECISION NOT NULL,
  "spentUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "allowedShopIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "nonce" TEXT NOT NULL,
  "revoked" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AgentMandate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgentMandate_nonce_key" ON "AgentMandate"("nonce");
CREATE INDEX IF NOT EXISTS "AgentMandate_agentKeyId_revoked_idx" ON "AgentMandate"("agentKeyId", "revoked");
CREATE INDEX IF NOT EXISTS "AgentMandate_userId_idx" ON "AgentMandate"("userId");
CREATE INDEX IF NOT EXISTS "AgentMandate_expiresAt_idx" ON "AgentMandate"("expiresAt");
