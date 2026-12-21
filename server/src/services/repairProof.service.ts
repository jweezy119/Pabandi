import { randomBytes } from 'crypto';
import { prisma } from '../utils/database';
import { canonicalJson, sha256Hex } from './outbox.service';

/**
 * Unguessable public handle for a NEW repair order.
 *
 * 18 random bytes = 144 bits, base64url. Not derived from the order id, VIN,
 * phone or any predictable field, so a proofId cannot be enumerated or crafted
 * from public information. The unique index is the backstop; a collision would
 * surface as P2002 rather than a silently duplicated proof.
 */
export function newRepairOrderProofId(): string {
  return `prf_${randomBytes(18).toString('base64url')}`;
}

const HASH_ONLY = /^[a-f0-9]{64}$/i;

/**
 * Recursively collect 64-char hex strings (SHA-256 digests) from an arbitrary
 * JSON value, dropping URLs, filenames and anything else that could identify a
 * person or point at a private file.
 */
function collectHashes(value: unknown, out: Set<string>): void {
  if (value == null) return;
  if (typeof value === 'string') {
    if (HASH_ONLY.test(value)) out.add(value.toLowerCase());
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectHashes(item, out);
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) collectHashes(v, out);
  }
}

export interface PublicRepairProof {
  proofId: string;
  status: string;
  fairPriceVerified: boolean;
  odometerIn: number | null;
  odometerOut: number | null;
  obdCodes: string[];
  totals: {
    totalUsd: number;
    depositUsd: number;
    paidUsd: number;
    taxRatePct: number;
    shopSuppliesFeeUsd: number;
  };
  hashes: {
    visionProofHash: string | null;
    consentHash: string;
    itemizedEstimateHash: string;
    auditHead: string;
    auditEntries: number;
    photoHashes: string[];
  };
  anchors: {
    arweave: { txId: string | null; url: string | null; status: string } | null;
    solana: { signature: string | null; chainHash: string | null; status: string } | null;
  };
  generatedAt: string;
}

/**
 * Builds the public, PII-free view of a repair order.
 *
 * Deliberately absent: clientName, clientPhone, business/address data, itemized
 * line descriptions, any DVI photo URL or file, and the legacy auditLog blob
 * (which has historically carried free text).
 */
export async function buildPublicRepairProof(proofId: string): Promise<PublicRepairProof | null> {
  const token = proofId.trim();
  if (!token || token.length > 128) return null;

  const order = await prisma.repairOrder.findUnique({
    where: { proofId: token },
    select: {
      id: true,
      status: true,
      fairPriceVerified: true,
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
      dviPhotos: true,
      proofId: true,
    },
  });
  if (!order || !order.proofId) return null;

  const consentHash = sha256Hex(canonicalJson(order.customerConsent ?? {}));
  const estimateHash = sha256Hex(canonicalJson(order.itemizedEstimate ?? {}));

  const photoHashes = new Set<string>();
  collectHashes(order.dviPhotos, photoHashes);

  const head = await prisma.repairOrderAuditEntry.findMany({
    where: { repairOrderId: order.id },
    orderBy: { sequence: 'desc' },
    take: 1,
    select: { entryHash: true, sequence: true },
  });

  const anchors = await prisma.outboxEvent.findMany({
    where: {
      aggregateType: 'RepairOrder',
      aggregateId: order.id,
      eventType: { in: ['repair.anchor.arweave', 'repair.anchor.solana'] },
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      eventType: true,
      status: true,
      arweaveTxId: true,
      solanaTxSignature: true,
      chainHash: true,
      createdAt: true,
    },
  });

  const arweave = anchors.find((a) => a.eventType === 'repair.anchor.arweave') ?? null;
  const solana = anchors.find((a) => a.eventType === 'repair.anchor.solana') ?? null;

  return {
    proofId: order.proofId,
    status: order.status,
    fairPriceVerified: order.fairPriceVerified,
    odometerIn: order.odometerIn,
    odometerOut: order.odometerOut,
    obdCodes: order.obdCodes ?? [],
    totals: {
      totalUsd: Number(order.totalAmount) || 0,
      depositUsd: Number(order.depositAmount) || 0,
      paidUsd: Number(order.amountPaid) || 0,
      taxRatePct: Number(order.taxRatePct) || 0,
      shopSuppliesFeeUsd: Number(order.shopSuppliesFee) || 0,
    },
    hashes: {
      visionProofHash: order.visionProofHash ?? null,
      consentHash,
      itemizedEstimateHash: estimateHash,
      auditHead: head[0]?.entryHash ?? null,
      auditEntries: head.length ? head[0].sequence : 0,
      photoHashes: [...photoHashes],
    },
    anchors: {
      arweave: arweave
        ? {
            txId: arweave.arweaveTxId ?? null,
            url: arweave.arweaveTxId ? `https://arweave.net/${arweave.arweaveTxId}` : null,
            status: arweave.status,
          }
        : null,
      solana: solana
        ? {
            signature: solana.solanaTxSignature ?? null,
            chainHash: solana.chainHash ?? null,
            status: solana.status,
          }
        : null,
    },
    generatedAt: new Date().toISOString(),
  };
}

