-- Passport verification evidence + append-only audit.
-- Idempotent: safe for the boot/pre-deploy bootstrap and for retries.
-- Statement order matters: plain CREATE work first, guarded type creation last
-- is unnecessary here because each block is independent, but no statement
-- depends on a previous one failing.

DO $$
BEGIN
  CREATE TYPE "VerificationHolderType" AS ENUM ('BUSINESS', 'USER', 'WORKER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "VerificationType" AS ENUM (
    'BUSINESS_REGISTRATION', 'TRADE_LICENSE', 'STATE_LICENSE', 'INSURANCE_COI',
    'IDENTITY_KYB', 'IDENTITY_DOCUMENT', 'SANCTIONS_DEBARMENT', 'PUBLIC_DOCKET_LIEN'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "VerificationStatus" AS ENUM (
    'UNVERIFIED', 'PENDING', 'VERIFIED', 'EXPIRED', 'REVOKED', 'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "VerificationMethod" AS ENUM (
    'MANUAL_REGISTRY_LOOKUP', 'DOCUMENT_REVIEW', 'PLATFORM_SIGNAL', 'OSINT_PUBLIC_RECORD'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "VerificationEvidence" (
    "id" TEXT NOT NULL,
    "holderType" "VerificationHolderType" NOT NULL,
    "holderId" TEXT NOT NULL,
    "type" "VerificationType" NOT NULL,
    "issuer" TEXT,
    "jurisdiction" TEXT,
    "identifierNumber" TEXT,
    "issuedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "status" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "method" "VerificationMethod",
    "sourceUrl" TEXT,
    "sourceSnapshotHash" TEXT,
    "sourceStorageKey" TEXT,
    "checkedBy" TEXT,
    "checkedAt" TIMESTAMP(3),
    "notes" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VerificationEvidence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VerificationAudit" (
    "id" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" "VerificationStatus",
    "toStatus" "VerificationStatus" NOT NULL,
    "method" "VerificationMethod",
    "reviewerId" TEXT,
    "notes" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VerificationAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "VerificationEvidence_holderType_holderId_type_status_idx"
  ON "VerificationEvidence"("holderType", "holderId", "type", "status");

CREATE INDEX IF NOT EXISTS "VerificationEvidence_holderId_createdAt_idx"
  ON "VerificationEvidence"("holderId", "createdAt");

CREATE INDEX IF NOT EXISTS "VerificationAudit_evidenceId_createdAt_idx"
  ON "VerificationAudit"("evidenceId", "createdAt");
