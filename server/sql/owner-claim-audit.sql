-- Owner-claim audit table and append-only trigger, applied by the raw-SQL
-- deploy path (`ensure-agent-tables.cjs` and `tableBootstrap.ts` at boot).
-- A migration alone never lands in production; this file is the same DDL in
-- the deploy hook's source of truth, so the trigger exists in both the CI
-- test database (prisma db push) and production.
--
-- Idempotent: the table/index are IF NOT EXISTS, the function is
-- CREATE OR REPLACE, and the trigger is dropped/recreated so re-running on a
-- live database is safe.

CREATE TABLE IF NOT EXISTS "OwnerClaimAudit" (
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

CREATE INDEX IF NOT EXISTS "OwnerClaimAudit_businessId_createdAt_idx"
  ON "OwnerClaimAudit"("businessId", "createdAt");

CREATE INDEX IF NOT EXISTS "OwnerClaimAudit_claimId_createdAt_idx"
  ON "OwnerClaimAudit"("claimId", "createdAt");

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

DROP TRIGGER IF EXISTS "OwnerClaimAudit_no_mutation" ON "OwnerClaimAudit";
CREATE TRIGGER "OwnerClaimAudit_no_mutation"
BEFORE UPDATE OR DELETE ON "OwnerClaimAudit"
FOR EACH ROW
EXECUTE FUNCTION "OwnerClaimAudit_no_mutation"();