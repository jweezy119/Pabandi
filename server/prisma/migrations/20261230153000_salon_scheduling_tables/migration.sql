-- Additive/idempotent Salon scheduling tables: Chairs, Shifts, Time Off
CREATE TABLE IF NOT EXISTS "SalonChair" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'general',
  "capacity" INTEGER NOT NULL DEFAULT 1,
  "assignedStylistIds" JSONB,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalonChair_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SalonChair_businessId_idx" ON "SalonChair"("businessId");

CREATE TABLE IF NOT EXISTS "SalonShift" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "stylistId" TEXT,
  "chairId" TEXT,
  "dayOfWeek" INTEGER,
  "overrideDate" TEXT,
  "startTime" TEXT NOT NULL DEFAULT '09:00',
  "endTime" TEXT NOT NULL DEFAULT '21:00',
  "breaks" JSONB,
  "isOff" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalonShift_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SalonShift_businessId_idx" ON "SalonShift"("businessId");
CREATE INDEX IF NOT EXISTS "SalonShift_businessId_stylistId_idx" ON "SalonShift"("businessId", "stylistId");
CREATE INDEX IF NOT EXISTS "SalonShift_businessId_chairId_idx" ON "SalonShift"("businessId", "chairId");

CREATE TABLE IF NOT EXISTS "SalonTimeOff" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "stylistId" TEXT,
  "chairId" TEXT,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "reason" TEXT,
  "recurrence" TEXT DEFAULT 'none',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalonTimeOff_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SalonTimeOff_businessId_idx" ON "SalonTimeOff"("businessId");
CREATE INDEX IF NOT EXISTS "SalonTimeOff_businessId_startAt_endAt_idx" ON "SalonTimeOff"("businessId", "startAt", "endAt");
