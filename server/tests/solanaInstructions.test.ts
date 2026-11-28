import { describe, it, expect } from 'vitest';
import { createHash } from 'crypto';
import { PublicKey } from '@solana/web3.js';
import { buildAnchorInstruction, accountMeta, u16Le } from '../src/utils/solana';

describe('raw Anchor-compatible escrow instructions', () => {
  it('uses the same initialize_escrow discriminator the oracle verifier pins', () => {
    const programId = new PublicKey('EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc');
    const ix = buildAnchorInstruction(programId, 'initialize_escrow', [
      accountMeta(programId, true, true),
    ]);
    const pinned = [243, 160, 77, 153, 11, 92, 48, 209];
    expect(Array.from(ix.data.slice(0, 8))).toEqual(pinned);
  });

  it('encodes u16 args little-endian for resolve_dispute', () => {
    expect(Array.from(u16Le(4321))).toEqual([0x10, 0xe1]);
    const expected = createHash('sha256').update('global:resolve_dispute').digest().subarray(0, 8);
    const programId = new PublicKey('EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc');
    const ix = buildAnchorInstruction(programId, 'resolve_dispute', [], u16Le(4321));
    expect(Array.from(ix.data.slice(0, 8))).toEqual(Array.from(expected));
    expect(Array.from(ix.data.slice(8))).toEqual([0x10, 0xe1]);
  });
});
