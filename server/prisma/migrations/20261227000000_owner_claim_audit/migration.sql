-- CreateTable
CREATE TABLE "OwnerClaimAudit" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resultCode" TEXT,
    "actorUserId" TEXT,
    "actorEmail" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OwnerClaimAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OwnerClaimAudit_businessId_createdAt_idx" ON "OwnerClaimAudit"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnerClaimAudit_claimId_createdAt_idx" ON "OwnerClaimAudit"("claimId", "createdAt");

-- Append-only enforcement: owner-claim audits are write-once and never
-- mutated or deleted by the application. A database trigger is the last line
-- of defence even if a future migration forgets the application convention.
CREATE OR REPLACE FUNCTION "OwnerClaimAudit_no_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'OwnerClaimAudit is append-only';
END;
$$;

CREATE TRIGGER "OwnerClaimAudit_no_mutation"
BEFORE UPDATE OR DELETE ON "OwnerClaimAudit"
FOR EACH ROW
EXECUTE FUNCTION "OwnerClaimAudit_no_mutation"();