-- Allow one owner to manage multiple Business workspaces (Salon, Auto Repair, Home Services, General CRM)
-- Additive / non-destructive: keeps ownerId column and non-unique Business_ownerId_idx intact.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeBusinessId" TEXT;
ALTER TABLE "Business" DROP CONSTRAINT IF EXISTS "Business_ownerId_key";
DROP INDEX IF EXISTS "Business_ownerId_key";
CREATE INDEX IF NOT EXISTS "Business_ownerId_idx" ON "Business"("ownerId");
