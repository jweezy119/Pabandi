import crypto from 'crypto';
import { prisma } from '../utils/database';
import { sendPaidProofWhatsApp } from './serviceCoordinatorWhatsApp.service';
import {
  anchorPaidProofToArweave,
  buildCanonicalPaidProofPayload,
  formatArweaveUrl,
} from './arweaveAnchor.service';

function generatePublicId(): string {
  return `paid_${crypto.randomBytes(12).toString('hex')}`;
}

export async function createPaidProof(input: {
  bookingId: string;
  workerId: string;
  amount: number;
  currency?: string;
  rail?: string;
  txHash?: string;
  receiptRef?: string;
  status?: string;
}) {
  const existing = await prisma.paidProof.findUnique({ where: { bookingId: input.bookingId } });
  if (existing) return existing;

  const publicId = generatePublicId();
  const issuedAt = new Date();
  const status = input.status || 'PAID';
  const currency = input.currency || 'USD';

  const { proofHash } = buildCanonicalPaidProofPayload({
    publicId,
    amount: input.amount,
    currency,
    rail: input.rail ?? null,
    txHash: input.txHash ?? null,
    status,
    issuedAt: issuedAt.toISOString(),
  });

  const created = await prisma.paidProof.create({
    data: {
      publicId,
      bookingId: input.bookingId,
      workerId: input.workerId,
      amount: input.amount,
      currency,
      rail: input.rail ?? null,
      txHash: input.txHash ?? null,
      receiptRef: input.receiptRef ?? null,
      proofHash,
      status,
      createdAt: issuedAt,
    },
  });

  // Best-effort permanent Arweave anchoring (<105 KiB = $0 via Turbo Solana signer)
  const anchor = await anchorPaidProofToArweave({
    publicId: created.publicId,
    amount: created.amount,
    currency: created.currency,
    rail: created.rail,
    txHash: created.txHash,
    status: created.status,
    issuedAt: created.createdAt.toISOString(),
  });

  if (anchor.arweaveTxId) {
    return prisma.paidProof.update({
      where: { id: created.id },
      data: { arweaveTxId: anchor.arweaveTxId },
    });
  }

  return created;
}

export async function getPaidProofByPublicId(publicId: string) {
  const proof = await prisma.paidProof.findUnique({ where: { publicId } });
  if (!proof) return null;
  return {
    ...proof,
    arweaveUrl: formatArweaveUrl(proof.arweaveTxId),
  };
}

export async function listPaidProofsForWorker(workerId: string) {
  return prisma.paidProof.findMany({
    where: { workerId },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Create the public proof and notify the worker. Every escrow release should
 * go through here so a payout is never without its proof.
 */
export async function issuePaidProof(input: {
  bookingId: string;
  workerId: string;
  amount: number;
  currency?: string;
  rail?: string;
  txHash?: string;
  receiptRef?: string;
  status?: string;
}) {
  const existing = await prisma.paidProof.findUnique({ where: { bookingId: input.bookingId } });
  const proof = existing ?? (await createPaidProof(input));

  if (!existing) {
    const worker = await prisma.user.findUnique({
      where: { id: input.workerId },
      select: { phone: true },
    });

    if (worker?.phone) {
      await sendPaidProofWhatsApp({
        recipientPhone: worker.phone,
        bookingId: input.bookingId,
        amount: proof.amount,
        currency: proof.currency,
        publicId: proof.publicId,
        rail: proof.rail,
        txHash: proof.txHash,
      });
    }
  }

  return proof;
}
