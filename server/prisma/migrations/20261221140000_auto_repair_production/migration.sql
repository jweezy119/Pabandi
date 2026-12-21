-- Production migration for Agentic US Auto Repair (schema-isolated for Prisma migrate diff)

ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "fairPriceScore" DOUBLE PRECISION NOT NULL DEFAULT 85.0;
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "communicationScore" DOUBLE PRECISION NOT NULL DEFAULT 85.0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'RepairOrderStatus'
  ) THEN
    CREATE TYPE "RepairOrderStatus" AS ENUM (
      'CHECKED_IN',
      'INSPECTING',
      'NEEDS_APPROVAL',
      'PENDING_MANUAL_REVIEW',
      'IN_PROGRESS',
      'READY'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "Vehicle" (
  "id" TEXT NOT NULL,
  "businessId" TEXT,
  "clientId" TEXT,
  "vin" TEXT NOT NULL,
  "year" INTEGER,
  "make" TEXT,
  "model" TEXT,
  "licensePlate" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Vehicle_vin_idx" ON "Vehicle"("vin");
CREATE INDEX IF NOT EXISTS "Vehicle_clientId_idx" ON "Vehicle"("clientId");
CREATE INDEX IF NOT EXISTS "Vehicle_businessId_idx" ON "Vehicle"("businessId");

CREATE TABLE IF NOT EXISTS "RepairOrder" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "clientPhone" TEXT,
  "clientName" TEXT,
  "serviceType" TEXT,
  "status" "RepairOrderStatus" NOT NULL DEFAULT 'CHECKED_IN',
  "itemizedEstimate" JSONB,
  "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "depositPaid" BOOLEAN NOT NULL DEFAULT false,
  "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "finalPaid" BOOLEAN NOT NULL DEFAULT false,
  "pickedUpAt" TIMESTAMP(3),
  "odometerIn" INTEGER,
  "odometerOut" INTEGER,
  "obdCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "obdExplanation" TEXT,
  "taxRatePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "shopSuppliesFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "returnOldParts" BOOLEAN NOT NULL DEFAULT false,
  "customerConsent" JSONB,
  "isBookedByAgent" BOOLEAN NOT NULL DEFAULT false,
  "fairPriceVerified" BOOLEAN NOT NULL DEFAULT false,
  "fairPriceReport" JSONB,
  "dviPhotos" JSONB,
  "visionProofHash" TEXT,
  "visionProofReport" JSONB,
  "auditLog" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RepairOrder_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "finalPaid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "pickedUpAt" TIMESTAMP(3);
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "odometerIn" INTEGER;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "odometerOut" INTEGER;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "obdCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "obdExplanation" TEXT;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "taxRatePct" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "shopSuppliesFee" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "returnOldParts" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RepairOrder" ADD COLUMN IF NOT EXISTS "customerConsent" JSONB;

CREATE INDEX IF NOT EXISTS "RepairOrder_businessId_idx" ON "RepairOrder"("businessId");
CREATE INDEX IF NOT EXISTS "RepairOrder_vehicleId_idx" ON "RepairOrder"("vehicleId");
CREATE INDEX IF NOT EXISTS "RepairOrder_status_idx" ON "RepairOrder"("status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'Vehicle_businessId_fkey'
  ) THEN
    ALTER TABLE "Vehicle"
      ADD CONSTRAINT "Vehicle_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'RepairOrder_businessId_fkey'
  ) THEN
    ALTER TABLE "RepairOrder"
      ADD CONSTRAINT "RepairOrder_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'RepairOrder_vehicleId_fkey'
  ) THEN
    ALTER TABLE "RepairOrder"
      ADD CONSTRAINT "RepairOrder_vehicleId_fkey"
      FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "DviMediaAsset" (
  "id" TEXT NOT NULL,
  "repairOrderId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'inspection',
  "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
  "bytesBase64" TEXT NOT NULL,
  "sha256" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DviMediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DviMediaAsset_repairOrderId_idx" ON "DviMediaAsset"("repairOrderId");
CREATE INDEX IF NOT EXISTS "DviMediaAsset_businessId_idx" ON "DviMediaAsset"("businessId");
