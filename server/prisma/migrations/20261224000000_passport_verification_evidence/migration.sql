-- Addons: passport verification evidence + append-only audit.
-- Additive and nullable-only; no existing table is altered.

-- CreateEnum
CREATE TYPE "VerificationHolderType" AS ENUM ('BUSINESS', 'USER', 'WORKER');

-- CreateEnum
CREATE TYPE "VerificationType" AS ENUM ('BUSINESS_REGISTRATION', 'TRADE_LICENSE', 'STATE_LICENSE', 'INSURANCE_COI', 'IDENTITY_KYB', 'IDENTITY_DOCUMENT', 'SANCTIONS_DEBARMENT', 'PUBLIC_DOCKET_LIEN');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'EXPIRED', 'REVOKED', 'REJECTED');

-- CreateEnum
CREATE TYPE "VerificationMethod" AS ENUM ('MANUAL_REGISTRY_LOOKUP', 'DOCUMENT_REVIEW', 'PLATFORM_SIGNAL', 'OSINT_PUBLIC_RECORD');

-- CreateTable
CREATE TABLE "VerificationEvidence" (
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

-- CreateTable
CREATE TABLE "VerificationAudit" (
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

-- CreateIndex
CREATE INDEX "VerificationEvidence_holderType_holderId_type_status_idx" ON "VerificationEvidence"("holderType", "holderId", "type", "status");

-- CreateIndex
CREATE INDEX "VerificationEvidence_holderId_createdAt_idx" ON "VerificationEvidence"("holderId", "createdAt");

-- CreateIndex
CREATE INDEX "VerificationAudit_evidenceId_createdAt_idx" ON "VerificationAudit"("evidenceId", "createdAt");

