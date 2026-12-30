-- Multi-business workspace support (idempotent runtime & deploy bootstrap)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeBusinessId" TEXT;
ALTER TABLE "Business" DROP CONSTRAINT IF EXISTS "Business_ownerId_key";
DROP INDEX IF EXISTS "Business_ownerId_key";
CREATE INDEX IF NOT EXISTS "Business_ownerId_idx" ON "Business"("ownerId");
