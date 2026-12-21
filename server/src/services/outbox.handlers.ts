import { prisma } from '../utils/database';
import { canonicalJson, sha256Hex, type ClaimedEvent } from './outbox.service';
import { sendMemoTransaction } from './agentReceiptAnchor.service';
import { uploadJsonToArweave } from './arweaveAnchor.service';
import { AnchorDisabledError } from './outbox.service';

/**
 * Outbox handlers: turn a queued intent into a permanent anchor.
 *
 * IDEMPOTENCY
 * -----------
 * The outbox row's idempotencyKey is hash(aggregateId|eventType|payloadHash), so
 * a retried delivery maps to the same intent. These handlers additionally check
 * for an existing COMPLETED anchor for the same aggregate before writing, which
 * covers the narrow case where the first upload succeeded but the response was
 * lost and the row was retried with a different payload hash.
 *
 * PRIVACY
 * -------
 * The document written to Arweave is rebuilt here from the repair order and is
 * PII-free by construction: no names, phones, plates, addresses, notes or
 * image URLs. Only hashes and totals travel.
 */

export interface AnchorResult {
  arweaveTxId?: string | null;
  solanaTxSignature?: string | null;
  chainHash?: string | null;
}

export interface RepairRecordDocument {
  schema: 'pabandi.repair-record.v1';
  repairOrderId: string;
  vinHash: string | null;
  odometerIn: number | null;
  odometerOut: number | null;
  obdCodes: string[];
  totals: {
    totalUsd: number;
    depositUsd: number;
    paidUsd: number;
    taxAmountUsd: number;
    shopSuppliesFeeUsd: number;
  };
  visionProofHash: string | null;
  consentHash: string;
  itemizedEstimateHash: string;
  audit: { sequence: number; entryHash: string };
  anchors: { rail: string; escrowPda: string | null };
  issuedAt: string;
}

function hashVin(vin: string | null | undefined): string | null {
  if (!vin || vin.trim().length === 0) return null;
  return sha256Hex(canonicalJson(vin.trim().toUpperCase()));
}

export async function buildRepairRecord(
  repairOrderId: string,
  event: ClaimedEvent,
): Promise<{ json: string; proofHash: string; document: RepairRecordDocument } | null> {
  const order = await prisma.repairOrder.findUnique({
    where: { id: repairOrderId },
    select: {
      id: true,
      odometerIn: true,
      odometerOut: true,
      obdCodes: true,
      totalAmount: true,
      depositAmount: true,
      amountPaid: true,
      taxRatePct: true,
      shopSuppliesFee: true,
      visionProofHash: true,
      customerConsent: true,
      itemizedEstimate: true,
      vehicle: { select: { vin: true } },
    },
  });
  if (!order) return null;

  const payload = (event.payloadJson ?? {}) as Record<string, unknown>;
  const sequence = typeof payload.auditSequence === 'number' ? payload.auditSequence : 0;
  const entryHash = typeof payload.auditEntryHash === 'string' ? payload.auditEntryHash : '';

  const total = Number(order.totalAmount) || 0;
  const document: RepairRecordDocument = {
    schema: 'pabandi.repair-record.v1',
    repairOrderId: order.id,
    vinHash: hashVin(order.vehicle?.vin),
    odometerIn: order.odometerIn,
    odometerOut: order.odometerOut,
    obdCodes: order.obdCodes ?? [],
    totals: {
      totalUsd: total,
      depositUsd: Number(order.depositAmount) || 0,
      paidUsd: Number(order.amountPaid) || 0,
      taxAmountUsd: Math.round((total * (Number(order.taxRatePct) || 0)) / 100 * 100) / 100,
      shopSuppliesFeeUsd: Number(order.shopSuppliesFee) || 0,
    },
    visionProofHash: order.visionProofHash ?? null,
    consentHash: sha256Hex(canonicalJson(order.customerConsent ?? {})),
    itemizedEstimateHash: sha256Hex(canonicalJson(order.itemizedEstimate ?? {})),
    audit: { sequence, entryHash },
    anchors: {
      rail: String(payload.rail ?? 'unknown'),
      escrowPda: (payload.escrowPda as string) ?? null,
    },
    issuedAt: new Date().toISOString(),
  };

  const json = canonicalJson(document);
  return { json, proofHash: sha256Hex(json), document };
}

async function uploadToArweave(json: string, tags: Array<{ name: string; value: string }>): Promise<string> {
  if (process.env.ARWEAVE_ANCHOR_ENABLED !== 'true') {
    throw new AnchorDisabledError('ARWEAVE_ANCHOR_ENABLED is not true');
  }
  if (!process.env.ARWEAVE_SOLANA_PRIVATE_KEY?.trim()) {
    throw new AnchorDisabledError('ARWEAVE_SOLANA_PRIVATE_KEY is unset');
  }

  const result = await uploadJsonToArweave({ json, tags });
  if (result.skippedReason) throw new AnchorDisabledError(result.skippedReason);
  if (!result.arweaveTxId) throw new Error('arweave_upload_returned_no_id');
  return result.arweaveTxId;
}

async function hasCompletedAnchor(
  aggregateId: string,
  eventType: string,
  field: 'arweaveTxId' | 'solanaTxSignature',
): Promise<boolean> {
  const prior = await prisma.outboxEvent.findFirst({
    where: {
      aggregateType: 'RepairOrder',
      aggregateId,
      eventType,
      status: 'COMPLETED',
      [field]: { not: null },
    },
    select: { id: true },
  });
  return Boolean(prior);
}

async function handleArweave(event: ClaimedEvent): Promise<AnchorResult> {
  if (await hasCompletedAnchor(event.aggregateId, 'repair.anchor.arweave', 'arweaveTxId')) {
    return { arweaveTxId: null };
  }

  const built = await buildRepairRecord(event.aggregateId, event);
  if (!built) throw new Error('repair_order_not_found');

  const txId = await uploadToArweave(built.json, [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'App-Name', value: 'Pabandi' },
    { name: 'Type', value: 'RepairRecord' },
    { name: 'Schema', value: 'pabandi.repair-record.v1' },
    { name: 'Repair-Order-Id', value: event.aggregateId },
    { name: 'Proof-Hash', value: built.proofHash },
  ]);
  if (!txId) throw new Error('arweave_upload_returned_no_id');
  return { arweaveTxId: txId, chainHash: built.proofHash };
}

async function handleSolana(event: ClaimedEvent): Promise<AnchorResult> {
  if (process.env.SOLANA_ANCHOR_ENABLED !== 'true') {
    throw new AnchorDisabledError('SOLANA_ANCHOR_ENABLED is not true');
  }
  if (await hasCompletedAnchor(event.aggregateId, 'repair.anchor.solana', 'solanaTxSignature')) {
    return { solanaTxSignature: null };
  }

  const built = await buildRepairRecord(event.aggregateId, event);
  if (!built) throw new Error('repair_order_not_found');

  if (!process.env.SOLANA_ORACLE_SECRET_KEY?.trim() && !process.env.SOLANA_PRIVATE_KEY?.trim()) {
    throw new AnchorDisabledError('SOLANA_ANCHOR_ENABLED is set but no oracle key is configured');
  }
  const memo = `pabandi.repair.v1|${event.aggregateId}|${built.proofHash}`;
  const signature = await sendMemoTransaction(memo);
  return { solanaTxSignature: signature, chainHash: built.proofHash };
}

export const outboxHandlers: Record<string, (event: ClaimedEvent) => Promise<AnchorResult>> = {
  'repair.anchor.arweave': handleArweave,
  'repair.anchor.solana': handleSolana,
};
