import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { merkleRoot } from './agentReceipts.service';

/**
 * Anchors batches of agent receipts outside Pabandi's own database.
 *
 * A hash chain proves a receipt was not edited in isolation, but the server
 * that wrote the chain could still rewrite all of it. Committing a Merkle root
 * to a public chain (here: the SPL Memo program, via the oracle signer) makes
 * that impossible without leaving a trace. The memo carries the root and the
 * leaf count; verification recomputes the root from the stored receipts.
 *
 * The sender is injectable so the batch bookkeeping is testable without RPC or
 * a funded key.
 */

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

export function buildBatchMemo(root: string, leafCount: number): string {
  return `pabandi:receipts:v1:${root}:${leafCount}`;
}

export type MemoSender = (memo: string) => Promise<string>;

export function parseSolanaKeypair(rawSecret: string): Keypair {
  const trimmed = rawSecret.trim();
  if (trimmed.startsWith('[')) {
    return Keypair.fromSecretKey(new Uint8Array(JSON.parse(trimmed)));
  }
  return Keypair.fromSecretKey(bs58.decode(trimmed));
}

export async function sendMemoTransaction(memo: string): Promise<string> {
  const secret = (process.env.SOLANA_ORACLE_SECRET_KEY || process.env.SOLANA_PRIVATE_KEY || '').trim();
  if (!secret) {
    throw new Error('SOLANA_ORACLE_SECRET_KEY or SOLANA_PRIVATE_KEY is required to anchor receipt batches');
  }

  const payer = parseSolanaKeypair(secret);
  const connection = new Connection(
    process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com',
    'confirmed',
  );

  const instruction = new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, 'utf8'),
  });
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  const transaction = new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash }).add(
    instruction,
  );
  transaction.sign(payer);

  const signature = await connection.sendRawTransaction(transaction.serialize());
  await connection.confirmTransaction(signature, 'confirmed');
  return signature;
}

export type AnchorResult =
  | { anchored: false; reason: 'no_unbatched_receipts' }
  | {
      anchored: true;
      batchId: string;
      root: string;
      leafCount: number;
      txSignature: string;
    };

export async function anchorReceiptBatch(
  options: { agentKeyId?: string; limit?: number; sendMemo?: MemoSender } = {},
): Promise<AnchorResult> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const rows = await prisma.agentReceipt.findMany({
    where: { merkleRoot: null, ...(options.agentKeyId ? { agentKeyId: options.agentKeyId } : {}) },
    orderBy: { seq: 'asc' },
    take: limit,
    select: { id: true, digest: true },
  });

  if (rows.length === 0) return { anchored: false, reason: 'no_unbatched_receipts' };

  const root = merkleRoot(rows.map((row) => row.digest));
  const memo = buildBatchMemo(root, rows.length);
  const txSignature = await (options.sendMemo ?? sendMemoTransaction)(memo);

  const batch = await prisma.$transaction(async (tx) => {
    const created = await tx.agentReceiptBatch.create({
      data: {
        root,
        leafCount: rows.length,
        agentKeyId: options.agentKeyId ?? null,
        txSignature,
        cluster: process.env.SOLANA_CLUSTER ?? 'devnet',
        anchoredAt: new Date(),
      },
    });
    await tx.agentReceipt.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: { merkleRoot: root },
    });
    return created;
  });

  logger.info(
    `[AgentReceipts] anchored batch ${batch.id} (${rows.length} receipts) at ${txSignature}`,
  );
  return { anchored: true, batchId: batch.id, root, leafCount: rows.length, txSignature };
}
