import crypto from 'crypto';
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { accountMeta, buildAnchorInstruction, TOKEN_PROGRAM_ID } from '../utils/solana';

/**
 * Backend adapter for the escrow v2 Anchor instructions.
 *
 * Mirrors `solana_escrow.service.ts`: instructions are built directly from the
 * program's account layout instead of pulling in the Anchor client runtime.
 * The account order in each builder MUST match the `#[derive(Accounts)]`
 * struct in `contracts/solana/pabandi_escrow/.../lib.rs` exactly.
 *
 * This module is deliberately chain-free: it builds and decodes, it does not
 * send. Sending/signing stays in the oracle service, where the key lives.
 */

export const ESCROW_V2_PROGRAM_ID = new PublicKey(
  process.env.SOLANA_ESCROW_PROGRAM_ID || 'EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc',
);

/** Must match `ReleaseMode` in the Anchor program. */
export enum ReleaseMode {
  Oracle = 0,
  Optimistic = 1,
  Milestone = 2,
}

/** Must match `EscrowV2Status`. */
export enum EscrowV2Status {
  Active = 0,
  FullyReleased = 1,
  Refunded = 2,
}

/** Must match `MilestoneStatus`. */
export enum MilestoneStatus {
  Pending = 0,
  ReleaseRequested = 1,
  Challenged = 2,
  Released = 3,
}

// ─── PDAs ───────────────────────────────────────────────────────────────────

export function deriveProtocolConfig(): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('protocol_config')], ESCROW_V2_PROGRAM_ID)[0];
}

export function deriveEscrowV2State(reservationId: Buffer, customer: PublicKey): PublicKey {
  if (reservationId.length !== 32) throw new Error('reservationId must be exactly 32 bytes');
  return PublicKey.findProgramAddressSync(
    [Buffer.from('escrow_v2'), reservationId, customer.toBuffer()],
    ESCROW_V2_PROGRAM_ID,
  )[0];
}

export function deriveEscrowV2Vault(escrowState: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('escrow_v2_vault'), escrowState.toBuffer()],
    ESCROW_V2_PROGRAM_ID,
  )[0];
}

export function deriveMilestone(escrowState: PublicKey, index: number): PublicKey {
  if (!Number.isInteger(index) || index < 0 || index > 255) throw new Error('index must be a u8');
  return PublicKey.findProgramAddressSync(
    [Buffer.from('milestone'), escrowState.toBuffer(), Buffer.from([index])],
    ESCROW_V2_PROGRAM_ID,
  )[0];
}

// ─── Argument encoding ─────────────────────────────────────────────────────

function u8(value: number): Buffer {
  if (!Number.isInteger(value) || value < 0 || value > 255) throw new Error('value must be a u8');
  return Buffer.from([value]);
}

function u16(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value, 0);
  return buffer;
}

function u64(value: bigint | number): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value), 0);
  return buffer;
}

function i64(value: bigint | number): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigInt64LE(BigInt(value), 0);
  return buffer;
}

function hash32(value: Buffer | Uint8Array, field: string): Buffer {
  const buffer = Buffer.from(value);
  if (buffer.length !== 32) throw new Error(`${field} must be exactly 32 bytes`);
  return buffer;
}

// ─── Instruction builders ──────────────────────────────────────────────────

export interface InitializeEscrowV2Params {
  customer: PublicKey;
  business: PublicKey;
  mint: PublicKey;
  reservationId: Buffer;
  policyHash: Buffer;
  termsHash: Buffer;
  totalAmount: bigint | number;
  platformFeeBps: number;
  releaseMode: ReleaseMode;
  challengeWindow: bigint | number;
  arbitrationWindow: bigint | number;
  deadline: bigint | number;
  nonce: bigint | number;
  tokenProgram?: PublicKey;
}

export function buildInitializeEscrowV2(params: InitializeEscrowV2Params): TransactionInstruction {
  const escrowState = deriveEscrowV2State(params.reservationId, params.customer);
  const vault = deriveEscrowV2Vault(escrowState);
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'initialize_escrow_v2',
    [
      accountMeta(params.customer, true, true),
      accountMeta(params.business),
      accountMeta(params.mint),
      accountMeta(deriveProtocolConfig()),
      accountMeta(escrowState, false, true),
      accountMeta(vault, false, true),
      accountMeta(SystemProgram.programId),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    Buffer.concat([
      hash32(params.reservationId, 'reservationId'),
      hash32(params.policyHash, 'policyHash'),
      hash32(params.termsHash, 'termsHash'),
      u64(params.totalAmount),
      u16(params.platformFeeBps),
      u8(params.releaseMode),
      i64(params.challengeWindow),
      i64(params.arbitrationWindow),
      i64(params.deadline),
      u64(params.nonce),
    ]),
  );
}

export function buildAddMilestone(params: {
  customer: PublicKey;
  escrowState: PublicKey;
  index: number;
  amount: bigint | number;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'add_milestone',
    [
      accountMeta(params.customer, true, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
      accountMeta(SystemProgram.programId),
    ],
    Buffer.concat([u8(params.index), u64(params.amount)]),
  );
}

export function buildFundEscrow(params: {
  customer: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  customerTokenAccount: PublicKey;
  vault: PublicKey;
  amount: bigint | number;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'fund_escrow',
    [
      accountMeta(params.customer, true, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(params.mint),
      accountMeta(params.customerTokenAccount, false, true),
      accountMeta(params.vault, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    u64(params.amount),
  );
}

export function buildSubmitEvidence(params: {
  submitter: PublicKey;
  escrowState: PublicKey;
  index: number;
  evidenceHash: Buffer;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'submit_evidence',
    [
      accountMeta(params.submitter, true),
      accountMeta(params.escrowState),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
    ],
    Buffer.concat([u8(params.index), hash32(params.evidenceHash, 'evidenceHash')]),
  );
}

export function buildRequestRelease(params: {
  business: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  businessTokenAccount: PublicKey;
  vault: PublicKey;
  index: number;
  bondAmount: bigint | number;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'request_release',
    [
      accountMeta(params.business, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
      accountMeta(params.vault, false, true),
      accountMeta(params.mint),
      accountMeta(params.businessTokenAccount, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    Buffer.concat([u8(params.index), u64(params.bondAmount)]),
  );
}

export function buildChallengeRelease(params: {
  customer: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  customerTokenAccount: PublicKey;
  vault: PublicKey;
  index: number;
  reasonHash: Buffer;
  bondAmount: bigint | number;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'challenge_release',
    [
      accountMeta(params.customer, true, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
      accountMeta(params.mint),
      accountMeta(params.customerTokenAccount, false, true),
      accountMeta(params.vault, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    Buffer.concat([
      u8(params.index),
      hash32(params.reasonHash, 'reasonHash'),
      u64(params.bondAmount),
    ]),
  );
}

export function buildReleaseMilestone(params: {
  cranker: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  businessTokenAccount: PublicKey;
  treasuryTokenAccount: PublicKey;
  index: number;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'release_milestone',
    [
      accountMeta(params.cranker, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
      accountMeta(params.mint),
      accountMeta(params.vault, false, true),
      accountMeta(params.businessTokenAccount, false, true),
      accountMeta(deriveProtocolConfig()),
      accountMeta(params.treasuryTokenAccount, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    u8(params.index),
  );
}

export function buildResolveChallenge(params: {
  signer: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  businessTokenAccount: PublicKey;
  customerTokenAccount: PublicKey;
  treasuryTokenAccount: PublicKey;
  index: number;
  businessBps: number;
  resolutionHash: Buffer;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'resolve_challenge',
    [
      accountMeta(params.signer, true),
      accountMeta(deriveProtocolConfig()),
      accountMeta(params.escrowState, false, true),
      accountMeta(deriveMilestone(params.escrowState, params.index), false, true),
      accountMeta(params.mint),
      accountMeta(params.vault, false, true),
      accountMeta(params.businessTokenAccount, false, true),
      accountMeta(params.customerTokenAccount, false, true),
      accountMeta(params.treasuryTokenAccount, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
    Buffer.concat([
      u8(params.index),
      u16(params.businessBps),
      hash32(params.resolutionHash, 'resolutionHash'),
    ]),
  );
}

export function buildRefundRemaining(params: {
  customer: PublicKey;
  escrowState: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  customerTokenAccount: PublicKey;
  tokenProgram?: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(
    ESCROW_V2_PROGRAM_ID,
    'refund_remaining',
    [
      accountMeta(params.customer, true, true),
      accountMeta(params.escrowState, false, true),
      accountMeta(params.mint),
      accountMeta(params.vault, false, true),
      accountMeta(params.customerTokenAccount, false, true),
      accountMeta(params.tokenProgram ?? TOKEN_PROGRAM_ID),
    ],
  );
}

export function buildCloseEscrow(params: {
  customer: PublicKey;
  escrowState: PublicKey;
}): TransactionInstruction {
  return buildAnchorInstruction(ESCROW_V2_PROGRAM_ID, 'close_escrow', [
    accountMeta(params.customer, true, true),
    accountMeta(params.escrowState, false, true),
  ]);
}

// ─── Account decoding ─────────────────────────────────────────────────────

export class Reader {
  private offset = 0;
  constructor(private readonly data: Buffer) {}
  u8(): number {
    const value = this.data.readUInt8(this.offset);
    this.offset += 1;
    return value;
  }
  u16(): number {
    const value = this.data.readUInt16LE(this.offset);
    this.offset += 2;
    return value;
  }
  u64(): bigint {
    const value = this.data.readBigUInt64LE(this.offset);
    this.offset += 8;
    return value;
  }
  i64(): bigint {
    const value = this.data.readBigInt64LE(this.offset);
    this.offset += 8;
    return value;
  }
  bytes(length: number): Buffer {
    const value = this.data.subarray(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }
  pubkey(): PublicKey {
    return new PublicKey(this.bytes(32));
  }
  remaining(): number {
    return this.data.length - this.offset;
  }
}

export interface EscrowV2State {
  version: number;
  reservationId: Buffer;
  customer: PublicKey;
  business: PublicKey;
  mint: PublicKey;
  policyHash: Buffer;
  termsHash: Buffer;
  totalAmount: bigint;
  allocatedAmount: bigint;
  fundedAmount: bigint;
  reservedAmount: bigint;
  releasedAmount: bigint;
  refundedAmount: bigint;
  platformFeeBps: number;
  releaseMode: ReleaseMode;
  challengeWindow: bigint;
  arbitrationWindow: bigint;
  deadline: bigint;
  milestoneCount: number;
  settledCount: number;
  challengedCount: number;
  status: EscrowV2Status;
  createdAt: bigint;
  nonce: bigint;
  stateBump: number;
  vaultBump: number;
}

export function decodeEscrowV2State(data: Buffer): EscrowV2State {
  const r = new Reader(data.subarray(8)); // skip the Anchor account discriminator
  const state: EscrowV2State = {
    version: r.u8(),
    reservationId: r.bytes(32),
    customer: r.pubkey(),
    business: r.pubkey(),
    mint: r.pubkey(),
    policyHash: r.bytes(32),
    termsHash: r.bytes(32),
    totalAmount: r.u64(),
    allocatedAmount: r.u64(),
    fundedAmount: r.u64(),
    reservedAmount: r.u64(),
    releasedAmount: r.u64(),
    refundedAmount: r.u64(),
    platformFeeBps: r.u16(),
    releaseMode: r.u8() as ReleaseMode,
    challengeWindow: r.i64(),
    arbitrationWindow: r.i64(),
    deadline: r.i64(),
    milestoneCount: r.u8(),
    settledCount: r.u8(),
    challengedCount: r.u8(),
    status: r.u8() as EscrowV2Status,
    createdAt: r.i64(),
    nonce: r.u64(),
    stateBump: r.u8(),
    vaultBump: r.u8(),
  };
  return state;
}

export interface MilestoneStateDecoded {
  escrow: PublicKey;
  index: number;
  amount: bigint;
  released: bigint;
  requestBondAmount: bigint;
  bondAmount: bigint;
  evidenceHash: Buffer;
  challengeReasonHash: Buffer;
  resolutionHash: Buffer;
  releaseRequestedAt: bigint;
  challengedAt: bigint;
  status: MilestoneStatus;
  bump: number;
}

export function decodeMilestoneState(data: Buffer): MilestoneStateDecoded {
  const r = new Reader(data.subarray(8));
  return {
    escrow: r.pubkey(),
    index: r.u8(),
    amount: r.u64(),
    released: r.u64(),
    requestBondAmount: r.u64(),
    bondAmount: r.u64(),
    evidenceHash: r.bytes(32),
    challengeReasonHash: r.bytes(32),
    resolutionHash: r.bytes(32),
    releaseRequestedAt: r.i64(),
    challengedAt: r.i64(),
    status: r.u8() as MilestoneStatus,
    bump: r.u8(),
  };
}

/** Anchor instruction discriminator: sha256("global:<name>")[0..8]. */
export function instructionDiscriminator(name: string): Buffer {
  return crypto.createHash('sha256').update(`global:${name}`).digest().subarray(0, 8);
}
