-- Additive: private, non-auditable note field.
--
-- The pickup free-text note previously lived inside RepairOrder.auditLog, which
-- is (a) mutable and (b) copied into anything that reads the log. It is now
-- written here instead: excluded from RepairOrderAuditEntry, from the hash
-- chain, from the outbox payload and from the public proof endpoint.
--
-- No index: this is looked up by order id, never queried or sorted on.

ALTER TABLE "RepairOrder" ADD COLUMN "internalNote" TEXT;
