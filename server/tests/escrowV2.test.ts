import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';
import {
  buildAddMilestone,
  buildChallengeRelease,
  buildCloseEscrow,
  buildInitializeEscrowV2,
  buildRefundRemaining,
  buildReleaseMilestone,
  buildRequestRelease,
  buildResolveChallenge,
  buildSubmitEvidence,
  decodeEscrowV2State,
  decodeMilestoneState,
  deriveEscrowV2State,
  deriveEscrowV2Vault,
  deriveMilestone,
  deriveProtocolConfig,
  instructionDiscriminator,
  EscrowV2Status,
  MilestoneStatus,
  ReleaseMode,
} from '../src/services/escrowV2.service';
import { decodeEscrowV2Logs, eventDiscriminator } from '../src/services/escrowV2Events';
import { TOKEN_PROGRAM_ID } from '../src/utils/solana';

const key = (n: number) => new PublicKey(Buffer.alloc(32, n));

const u8 = (n: number) => Buffer.from([n]);
const u16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u64 = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
const i64 = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(n);
  return b;
};

describe('escrow v2 PDAs and discriminators', () => {
  it('derives stable, distinct PDAs', () => {
    const reservationId = Buffer.alloc(32, 7);
    const customer = key(1);
    const state = deriveEscrowV2State(reservationId, customer);
    const vault = deriveEscrowV2Vault(state);
    const milestone0 = deriveMilestone(state, 0);
    const milestone1 = deriveMilestone(state, 1);

    expect(deriveEscrowV2State(reservationId, customer).equals(state)).toBe(true);
    expect(new Set([state, vault, milestone0, milestone1]).size).toBe(4);
    expect(deriveProtocolConfig().toBase58().length).toBeGreaterThan(30);
  });

  it('rejects a reservation id that is not 32 bytes', () => {
    expect(() => deriveEscrowV2State(Buffer.alloc(31), key(1))).toThrow(/32 bytes/);
  });

  it('uses the Anchor instruction discriminator', () => {
    expect(instructionDiscriminator('initialize_escrow_v2')).toEqual(
      crypto.createHash('sha256').update('global:initialize_escrow_v2').digest().subarray(0, 8),
    );
  });
});

describe('escrow v2 instruction encoding', () => {
  it('encodes initialize_escrow_v2 arguments in program order', () => {
    const reservationId = Buffer.alloc(32, 1);
    const policyHash = Buffer.alloc(32, 2);
    const termsHash = Buffer.alloc(32, 3);
    const ix = buildInitializeEscrowV2({
      customer: key(4),
      business: key(5),
      mint: key(6),
      reservationId,
      policyHash,
      termsHash,
      totalAmount: 100_000_000n,
      platformFeeBps: 150,
      releaseMode: ReleaseMode.Optimistic,
      challengeWindow: 3600n,
      arbitrationWindow: 7200n,
      deadline: 1_900_000_000n,
      nonce: 42n,
    });

    expect(ix.data.subarray(0, 8)).toEqual(instructionDiscriminator('initialize_escrow_v2'));
    let o = 8;
    const take = (n: number) => {
      const slice = ix.data.subarray(o, o + n);
      o += n;
      return slice;
    };
    expect(take(32)).toEqual(reservationId);
    expect(take(32)).toEqual(policyHash);
    expect(take(32)).toEqual(termsHash);
    expect(take(8).readBigUInt64LE()).toBe(100_000_000n);
    expect(take(2).readUInt16LE()).toBe(150);
    expect(take(1)[0]).toBe(ReleaseMode.Optimistic);
    expect(take(8).readBigInt64LE()).toBe(3600n);
    expect(take(8).readBigInt64LE()).toBe(7200n);
    expect(take(8).readBigInt64LE()).toBe(1_900_000_000n);
    expect(take(8).readBigUInt64LE()).toBe(42n);
    expect(o).toBe(ix.data.length);
  });

  it('lays out request_release accounts in the program order', () => {
    const business = key(1);
    const escrowState = key(2);
    const mint = key(3);
    const businessAta = key(4);
    const vault = key(5);
    const ix = buildRequestRelease({
      business,
      escrowState,
      mint,
      businessTokenAccount: businessAta,
      vault,
      index: 2,
      bondAmount: 5_000_000n,
    });

    expect(ix.keys.map((k) => k.pubkey.toBase58())).toEqual([
      business.toBase58(),
      escrowState.toBase58(),
      deriveMilestone(escrowState, 2).toBase58(),
      vault.toBase58(),
      mint.toBase58(),
      businessAta.toBase58(),
      TOKEN_PROGRAM_ID.toBase58(),
    ]);
    expect(ix.keys[0].isSigner).toBe(true);
    expect(ix.data.subarray(8)[0]).toBe(2);
    expect(ix.data.subarray(9).readBigUInt64LE()).toBe(5_000_000n);
  });

  it('builds every v2 instruction with its own discriminator', () => {
    const escrowState = key(2);
    const mint = key(3);
    const ata = key(4);
    const vault = key(5);
    const builders: Array<[string, ReturnType<typeof buildCloseEscrow>]> = [
      ['add_milestone', buildAddMilestone({ customer: key(1), escrowState, index: 0, amount: 1n })],
      ['submit_evidence', buildSubmitEvidence({ submitter: key(1), escrowState, index: 0, evidenceHash: Buffer.alloc(32) })],
      ['challenge_release', buildChallengeRelease({ customer: key(1), escrowState, mint, customerTokenAccount: ata, vault, index: 0, reasonHash: Buffer.alloc(32), bondAmount: 1n })],
      ['release_milestone', buildReleaseMilestone({ cranker: key(1), escrowState, mint, vault, businessTokenAccount: ata, treasuryTokenAccount: ata, index: 0 })],
      ['resolve_challenge', buildResolveChallenge({ signer: key(1), escrowState, mint, vault, businessTokenAccount: ata, customerTokenAccount: ata, treasuryTokenAccount: ata, index: 0, businessBps: 5000, resolutionHash: Buffer.alloc(32) })],
      ['refund_remaining', buildRefundRemaining({ customer: key(1), escrowState, mint, vault, customerTokenAccount: ata })],
      ['close_escrow', buildCloseEscrow({ customer: key(1), escrowState })],
    ];
    for (const [name, ix] of builders) {
      expect(ix.data.subarray(0, 8), name).toEqual(instructionDiscriminator(name));
    }
  });
});

describe('escrow v2 account decoding', () => {
  it('decodes EscrowStateV2', () => {
    const escrow = key(1);
    const customer = key(2);
    const business = key(3);
    const mint = key(4);
    const reservationId = Buffer.alloc(32, 9);
    const data = Buffer.concat([
      Buffer.alloc(8, 0xaa),
      u8(2),
      reservationId,
      customer.toBuffer(),
      business.toBuffer(),
      mint.toBuffer(),
      Buffer.alloc(32, 1),
      Buffer.alloc(32, 2),
      u64(100n),
      u64(90n),
      u64(80n),
      u64(70n),
      u64(60n),
      u64(50n),
      u16(150),
      u8(1),
      i64(3600n),
      i64(7200n),
      i64(99999n),
      u8(3),
      u8(2),
      u8(1),
      u8(0),
      i64(123n),
      u64(7n),
      u8(254),
      u8(253),
    ]);

    const state = decodeEscrowV2State(data);
    expect(state.version).toBe(2);
    expect(state.reservationId).toEqual(reservationId);
    expect(state.customer.equals(customer)).toBe(true);
    expect(state.business.equals(business)).toBe(true);
    expect(state.mint.equals(mint)).toBe(true);
    expect(state.totalAmount).toBe(100n);
    expect(state.reservedAmount).toBe(70n);
    expect(state.platformFeeBps).toBe(150);
    expect(state.releaseMode).toBe(ReleaseMode.Optimistic);
    expect(state.arbitrationWindow).toBe(7200n);
    expect(state.milestoneCount).toBe(3);
    expect(state.status).toBe(EscrowV2Status.Active);
    expect(state.stateBump).toBe(254);
    expect(state.vaultBump).toBe(253);
  });

  it('decodes MilestoneState', () => {
    const escrow = key(1);
    const data = Buffer.concat([
      Buffer.alloc(8, 0xbb),
      escrow.toBuffer(),
      u8(1),
      u64(40n),
      u64(40n),
      u64(5n),
      u64(10n),
      Buffer.alloc(32, 3),
      Buffer.alloc(32, 4),
      Buffer.alloc(32, 5),
      i64(1000n),
      i64(1100n),
      u8(3),
      u8(200),
    ]);

    const milestone = decodeMilestoneState(data);
    expect(milestone.escrow.equals(escrow)).toBe(true);
    expect(milestone.index).toBe(1);
    expect(milestone.amount).toBe(40n);
    expect(milestone.requestBondAmount).toBe(5n);
    expect(milestone.bondAmount).toBe(10n);
    expect(milestone.challengedAt).toBe(1100n);
    expect(milestone.status).toBe(MilestoneStatus.Released);
    expect(milestone.bump).toBe(200);
  });
});

describe('escrow v2 event decoding', () => {
  it('decodes an event from program logs with a stable id', () => {
    const escrow = key(1);
    const payload = Buffer.concat([
      eventDiscriminator('ChallengeResolved'),
      escrow.toBuffer(),
      u8(2),
      u16(3000),
      u64(29_550_000n),
      u64(70_000_000n),
      u64(450_000n),
      Buffer.alloc(32, 5),
    ]);
    const logs = [
      'Program log: Instruction: ResolveChallenge',
      `Program data: ${payload.toString('base64')}`,
    ];

    const events = decodeEscrowV2Logs(logs, 'sig123');
    expect(events).toHaveLength(1);
    expect(events[0].name).toBe('ChallengeResolved');
    expect(events[0].id).toBe('sig123:0');
    expect(events[0].data.escrow).toBe(escrow.toBase58());
    expect(events[0].data.businessBps).toBe(3000);
    expect(events[0].data.businessPayout).toBe(29_550_000n);
    expect(events[0].data.resolutionHash).toBe(Buffer.alloc(32, 5).toString('hex'));
  });

  it('ignores unknown and malformed program data', () => {
    const logs = [
      `Program data: ${Buffer.concat([Buffer.alloc(8, 0xff), Buffer.alloc(10)]).toString('base64')}`,
      'Program data: not-base64!!!',
      'Program log: ordinary line',
    ];
    expect(decodeEscrowV2Logs(logs, 'sig')).toEqual([]);
  });
});
