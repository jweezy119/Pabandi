-- Idempotent runtime/deploy DDL for Blueprint & Vertical Pack Isolation
ALTER TABLE "BusinessSettings" ADD COLUMN IF NOT EXISTS "activeBlueprintId" TEXT;
ALTER TABLE "BusinessSettings" ADD COLUMN IF NOT EXISTS "enabledBlueprintIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BusinessSettings" ADD COLUMN IF NOT EXISTS "activePacks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "CrmObjectDefinition" ADD COLUMN IF NOT EXISTS "blueprintId" TEXT;
ALTER TABLE "CrmObjectDefinition" ADD COLUMN IF NOT EXISTS "vertical" TEXT;
