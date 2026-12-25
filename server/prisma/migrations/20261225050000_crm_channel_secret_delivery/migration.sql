-- Add per-business channel ingest secrets and an ingest delivery log.
-- Additive, nullable-safe, and safe to re-run.

CREATE TABLE IF NOT EXISTS "CrmChannelSecret" (
  "id"              TEXT NOT NULL,
  "businessId"      TEXT NOT NULL,
  "encryptedSecret" TEXT NOT NULL,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrmChannelSecret_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CrmChannelSecret_businessId_key"
  ON "CrmChannelSecret"("businessId");

CREATE TABLE IF NOT EXISTS "CrmIngestDelivery" (
  "id"           TEXT NOT NULL,
  "businessId"   TEXT NOT NULL,
  "source"       TEXT NOT NULL DEFAULT 'webhook',
  "status"       TEXT NOT NULL DEFAULT 'RECEIVED',
  "httpStatus"   INTEGER,
  "responseText" TEXT,
  "payload"      JSONB,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrmIngestDelivery_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CrmIngestDelivery_businessId_createdAt_idx"
  ON "CrmIngestDelivery"("businessId", "createdAt");