-- Idempotent equivalent lives in sql/shipped-migrations.sql, which is what the
-- deploy hook and the boot-time bootstrap actually execute in production.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "microsoftId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_microsoftId_key" ON "User"("microsoftId");
