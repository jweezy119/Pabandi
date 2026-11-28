import { createHash } from 'crypto';
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getCreateAssociatedTokenInstruction,
  getTransferCheckedInstruction,
  getTransferInstruction,
} from '@solana-program/token';

export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

/** ATA derivation without the deprecated @solana/spl-token package. */
export async function deriveAssociatedTokenAddress(
  mint: PublicKey,
  owner: PublicKey,
  tokenProgram: PublicKey = TOKEN_PROGRAM_ID,
): Promise<PublicKey> {
  const [pda] = await findAssociatedTokenPda({
    mint: mint.toBase58() as any,
    owner: owner.toBase58() as any,
    tokenProgram: tokenProgram.toBase58() as any,
  });
  return new PublicKey(pda);
}

function discriminator(instructionName: string): Buffer {
  return createHash('sha256').update(`global:${instructionName}`).digest().subarray(0, 8);
}

type AccountMeta = { pubkey: PublicKey; isSigner: boolean; isWritable: boolean };

/**
 * Builds an Anchor-compatible instruction directly from the IDL account list.
 * Avoids the @coral-xyz/anchor runtime and its unfixed `toml` advisory.
 */
export function buildAnchorInstruction(
  programId: PublicKey,
  instructionName: string,
  accounts: AccountMeta[],
  args: Buffer = Buffer.alloc(0),
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: accounts,
    data: Buffer.concat([discriminator(instructionName), args]),
  });
}

/** Convert a kit instruction from @solana-program/token into a web3.js instruction. */
export function toLegacyInstruction(ix: any): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress as string),
    keys: (ix.accounts || []).map((account: any) => ({
      pubkey: new PublicKey(account.address as string),
      isSigner: account.role === 2 || account.role === 3,
      isWritable: account.role === 1 || account.role === 3,
    })),
    data: Buffer.from(ix.data as Uint8Array),
  });
}

export function createAtaInstruction(
  payer: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
  ata: PublicKey,
  tokenProgram: PublicKey = TOKEN_PROGRAM_ID,
  idempotent = false,
): TransactionInstruction {
  const input = {
    payer: payer.toBase58() as any,
    owner: owner.toBase58() as any,
    mint: mint.toBase58() as any,
    ata: ata.toBase58() as any,
    tokenProgram: tokenProgram.toBase58() as any,
  };
  return toLegacyInstruction(
    idempotent
      ? getCreateAssociatedTokenIdempotentInstruction(input)
      : getCreateAssociatedTokenInstruction(input),
  );
}

export function createTransferInstruction(
  source: PublicKey,
  destination: PublicKey,
  authority: PublicKey,
  amount: bigint,
  tokenProgram: PublicKey = TOKEN_PROGRAM_ID,
  mint?: PublicKey,
  decimals?: number,
): TransactionInstruction {
  const input: any = {
    source: source.toBase58(),
    destination: destination.toBase58(),
    authority: authority.toBase58(),
    amount,
  };
  const ix = mint && decimals !== undefined
    ? getTransferCheckedInstruction({ ...input, mint: mint.toBase58(), decimals })
    : getTransferInstruction(input);
  return toLegacyInstruction(ix);
}

export const accountMeta = (
  pubkey: PublicKey,
  isSigner = false,
  isWritable = false,
): AccountMeta => ({ pubkey, isSigner, isWritable });

export function u16Le(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value, 0);
  return buffer;
}
