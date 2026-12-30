-- AddUserActiveBusiness (idempotent)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeBusinessId" TEXT;
