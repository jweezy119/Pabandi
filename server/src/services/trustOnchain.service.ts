import { createHash } from 'crypto';
import {
  Connection, Keypair, PublicKey, Transaction, TransactionInstruction,
} from '@solana/web3.js';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import IDL from '../utils/pabandi_escrow.json';

export interface AttestationInput {
  passportId: string;
  eventType: string;
  referenceId: string;
  metadata?: Record<string, unknown>;
}

const PROGRAM_ID = new PublicKey(
  process.env.SOLANA_ESCROW_PROGRAM_ID || (IDL as any).address,
);

/** Write an attestation to the escrow program's oracle-owned PDA. */
async function issueOnchain(input: AttestationInput, score: number): Promise<string | null> {
  const secret = process.env.SOLANA_ORACLE_SECRET_KEY;
  if (!secret) return null;
  try {
    const oracle = Keypair.fromSecretKey(new Uint8Array(JSON.parse(secret)));
    const passport = await prisma.trustPassport.findUnique({
      where: { id: input.passportId },
      select: { walletAddress: true },
    });
    if (!passport?.walletAddress) return null;
    const wallet = new PublicKey(passport.walletAddress);
    const protocolConfig = PublicKey.findProgramAddressSync([Buffer.from('protocol_config')], PROGRAM_ID)[0];
    const attestation = PublicKey.findProgramAddressSync(
      [Buffer.from('attestation'), wallet.toBuffer()],
      PROGRAM_ID,
    )[0];

    const eventType = Buffer.alloc(24);
    Buffer.from(input.eventType).subarray(0, 24).copy(eventType);
    const referenceId = Buffer.alloc(64);
    Buffer.from(input.referenceId).subarray(0, 64).copy(referenceId);
    const discriminator = createHash('sha256').update('global:issue_attestation').digest().subarray(0, 8);
    const data = Buffer.concat([discriminator, eventType, referenceId, Buffer.from([Math.max(0, Math.min(100, score))])]);

    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: wallet, isSigner: false, isWritable: false },
        { pubkey: oracle.publicKey, isSigner: true, isWritable: true },
        { pubkey: protocolConfig, isSigner: false, isWritable: false },
        { pubkey: attestation, isSigner: false, isWritable: true },
        { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
      ],
      data,
    });

    const connection = new Connection(
      process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com',
      'confirmed',
    );
    const tx = new Transaction().add(ix);
    return await connection.sendTransaction(tx, [oracle], { skipPreflight: false });
  } catch (error) {
    logger.warn(`[TrustOnchain] on-chain issue failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * Off-chain attestation record. An on-chain transaction signature is attached
 * by the oracle writer when available; the row itself is the source of truth
 * for the trust pages and is idempotent per (passport, event, reference).
 */
export async function writeAttestation(input: AttestationInput) {
  const network = process.env.SOLANA_CLUSTER || 'devnet';
  const cluster = network === 'mainnet-beta' || network === 'mainnet' ? '' : '?cluster=devnet';
  const explorerBase = 'https://explorer.solana.com/tx/';

  const attestation = await prisma.trustAttestation.upsert({
    where: {
      passportId_eventType_referenceId: {
        passportId: input.passportId,
        eventType: input.eventType,
        referenceId: input.referenceId,
      },
    },
    create: {
      passportId: input.passportId,
      eventType: input.eventType,
      referenceId: input.referenceId,
      network,
      payload: (input.metadata || {}) as any,
    },
    update: {},
  });

  if (!attestation.txSignature) {
    const score = Number((input.metadata as any)?.score ?? 50);
    const txSignature = await issueOnchain(input, score);
    if (txSignature) {
      await prisma.trustAttestation.update({
        where: { id: attestation.id },
        data: {
          txSignature,
          explorerUrl: `${explorerBase}${txSignature}${cluster}`,
        },
      });
      logger.info(`[TrustOnchain] attestation ${attestation.id} written on ${network}: ${txSignature}`);
    }
  }
  return prisma.trustAttestation.findUnique({ where: { id: attestation.id } });
}

export async function getAttestationsForPassport(passportId: string) {
  return prisma.trustAttestation.findMany({
    where: { passportId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function revokeAttestation(id: string) {
  return prisma.trustAttestation.update({
    where: { id },
    data: { revokedAt: new Date() },
  });
}

/** Attach an on-chain transaction signature to an existing attestation. */
export async function attachTransaction(passportId: string, eventType: string, referenceId: string, txSignature: string) {
  const network = process.env.SOLANA_CLUSTER || 'devnet';
  const cluster = network === 'mainnet-beta' || network === 'mainnet' ? '' : '?cluster=devnet';
  try {
    return await prisma.trustAttestation.update({
      where: {
        passportId_eventType_referenceId: { passportId, eventType, referenceId },
      },
      data: { txSignature, explorerUrl: `https://explorer.solana.com/tx/${txSignature}${cluster}` },
    });
  } catch (error) {
    logger.warn(`[TrustOnchain] could not attach tx ${txSignature}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
