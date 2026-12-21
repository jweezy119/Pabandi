-- Sprint 4: transactional outbox, hash-chained repair audit, proof tokens.
-- Additive only. No existing column is altered or dropped, so the Fly release
-- command (prisma migrate deploy) can run against live traffic safely.

-- ── OutboxEvent ────────────────────────────────────────────────────────────
-- Durable work queue written in the same transaction as the state change it
-- belongs to. Anchors run from a separate worker, so a slow or failed Arweave
-- or Solana write can never roll back or delay a settlement.

CREATE TABLE "OutboxEvent" (
  "id"               TEXT        NOT NULL,
  "eventType"        TEXT        NOT NULL,
  "aggregateType"    TEXT        NOT NULL,
  "aggregateId"      TEXT        NOT NULL,
  "idempotencyKey"   TEXT        NOT NULL,
  "payloadHash"      TEXT        NOT NULL,
  "payloadJson"      JSONB       NOT NULL,
  "status"           TEXT        NOT NULL DEFAULT 'PENDING',
  "attempts"         INTEGER     NOT NULL DEFAULT 0,
  "maxAttempts"      INTEGER     NOT NULL DEFAULT 5,
  "nextAttemptAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt"         TIMESTAMP(3),
  "lockedBy"         TEXT,
  "lastError"        TEXT,
  "arweaveTxId"      TEXT,
  "solanaTxSignature" TEXT,
  "chainHash"        TEXT,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OutboxEvent_idempotencyKey_key" UNIQUE ("idempotencyKey"),
  CONSTRAINT "OutboxEvent_status_check" CHECK ("status" IN (
    'PENDING', 'PROCESSING', 'COMPLETED', 'SKIPPED_DISABLED', 'FAILED'
  ))
);

CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent"("status", "nextAttemptAt");
CREATE INDEX "OutboxEvent_aggregateId_idx" ON "OutboxEvent"("aggregateId");

-- ── RepairOrderAuditEntry ──────────────────────────────────────────────────
-- Append-only, hash-chained ledger per repair order. One row per state change,
-- linked to the previous row so any edit or deletion breaks the chain.

CREATE TABLE "RepairOrderAuditEntry" (
  "id"            TEXT        NOT NULL,
  "repairOrderId" TEXT        NOT NULL,
  "sequence"      INTEGER     NOT NULL,
  "action"        TEXT        NOT NULL,
  "payloadHash"   TEXT        NOT NULL,
  "prevHash"      TEXT        NOT NULL,
  "entryHash"     TEXT        NOT NULL,
  "actorType"     TEXT        NOT NULL,
  "actorId"       TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RepairOrderAuditEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RepairOrderAuditEntry_repairOrderId_sequence_key" UNIQUE ("repairOrderId", "sequence"),
  CONSTRAINT "RepairOrderAuditEntry_repairOrderId_fkey"
    FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RepairOrderAuditEntry_repairOrderId_sequence_idx"
  ON "RepairOrderAuditEntry"("repairOrderId", "sequence");

CREATE INDEX "RepairOrderAuditEntry_repairOrderId_idx"
  ON "RepairOrderAuditEntry"("repairOrderId");

-- ── RepairOrder.proofId ────────────────────────────────────────────────────
-- Unguessable public handle. The verification endpoint resolves only by this,
-- never by VIN, so there is nothing to enumerate.

ALTER TABLE "RepairOrder" ADD COLUMN "proofId" TEXT;

-- Backfill existing rows. md5 over the id plus fresh randomness: not
-- guessable, unique per row, and stable once written. md5() is built into
-- Postgres, so no pgcrypto extension is required.
UPDATE "RepairOrder"
SET "proofId" = 'proof_' || left(md5(id || ':' || clock_timestamp()::text || ':' || random()::text), 32)
WHERE "proofId" IS NULL;

CREATE UNIQUE INDEX "RepairOrder_proofId_key" ON "RepairOrder"("proofId");
