#!/usr/bin/env npx tsx
/**
 * Verify that the raw escrow instructions built by src/utils/solana.ts still
 * match the checked-in IDL. Run before every escrow release:
 *
 *   npm run verify:escrow            # offline contract check
 *   npm run verify:escrow -- --live  # also probe the program on the configured cluster
 */
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { Connection, PublicKey } from '@solana/web3.js';
import {
  buildAnchorInstruction,
  accountMeta,
  u16Le,
  TOKEN_PROGRAM_ID,
} from '../src/utils/solana';

const IDL = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../src/utils/pabandi_escrow.json'), 'utf8'),
);
const PROGRAM_ID = new PublicKey(
  process.env.SOLANA_ESCROW_PROGRAM_ID || IDL.address || 'EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc',
);

type ExpectedAccount = [name: string, isSigner: boolean, isWritable: boolean];

// Mirrors the account lists in src/services/solana_escrow.service.ts.
const EXPECTED: Record<string, ExpectedAccount[]> = {
  release_escrow: [
    ['oracleTrigger', true, false],
    ['protocolConfig', false, false],
    ['customer', false, true],
    ['mint', false, false],
    ['escrowState', false, true],
    ['vaultTokenAccount', false, true],
    ['businessTokenAccount', false, true],
    ['treasuryTokenAccount', false, true],
    ['tokenProgram', false, false],
  ],
  resolve_dispute: [
    ['oracleTrigger', true, false],
    ['protocolConfig', false, false],
    ['customer', false, true],
    ['mint', false, false],
    ['escrowState', false, true],
    ['vaultTokenAccount', false, true],
    ['businessTokenAccount', false, true],
    ['customerTokenAccount', false, true],
    ['treasuryTokenAccount', false, true],
    ['tokenProgram', false, false],
  ],
  refund_escrow: [
    ['customer', true, true],
    ['mint', false, false],
    ['escrowState', false, true],
    ['vaultTokenAccount', false, true],
    ['customerTokenAccount', false, true],
    ['tokenProgram', false, false],
  ],
  issue_attestation: [
    ['wallet', false, false],
    ['oracle', true, true],
    ['protocolConfig', false, false],
    ['attestation', false, true],
    ['systemProgram', false, false],
  ],
  revoke_attestation: [
    ['oracle', true, false],
    ['protocolConfig', false, false],
    ['attestation', false, true],
  ],
};

const camel = (name: string) => name.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
const dummyKey = (i: number) => new PublicKey(new Uint8Array(32).fill(i + 1));

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  if (!ok) failures += 1;
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
}

for (const [instructionName, expected] of Object.entries(EXPECTED)) {
  const idlInstruction = IDL.instructions.find((i: any) => i.name === instructionName);
  if (!idlInstruction) {
    check(`${instructionName}: present in IDL`, false);
    continue;
  }

  const idlAccounts: ExpectedAccount[] = idlInstruction.accounts.map((a: any) => [
    a.name,
    Boolean(a.signer),
    Boolean(a.writable),
  ]);
  const normalized = idlAccounts.map(([name, signer, writable]) => [camel(name), signer, writable]);

  check(
    `${instructionName}: code account list matches IDL`,
    JSON.stringify(expected) === JSON.stringify(normalized),
    `${expected.length} metas`,
  );

  const ix = buildAnchorInstruction(
    PROGRAM_ID,
    instructionName,
    expected.map(([name, signer, writable], i) =>
      accountMeta(name === 'tokenProgram' ? TOKEN_PROGRAM_ID : dummyKey(i), signer, writable),
    ),
    instructionName === 'resolve_dispute' ? u16Le(5000) : undefined,
  );

  const expectedDiscriminator = createHash('sha256')
    .update(`global:${instructionName}`)
    .digest()
    .subarray(0, 8);
  check(
    `${instructionName}: discriminator matches IDL`,
    Buffer.from(ix.data.slice(0, 8)).equals(expectedDiscriminator),
    Array.from(expectedDiscriminator).join(','),
  );
  check(`${instructionName}: flags match built instruction`, ix.keys.every((meta, i) =>
    meta.isSigner === expected[i][1] && meta.isWritable === expected[i][2],
  ));
  if (expected.some(([name]) => name === 'tokenProgram')) {
    check(`${instructionName}: token program is SPL Token`, ix.keys.some((meta) =>
      meta.pubkey.equals(TOKEN_PROGRAM_ID),
    ));
  }
}

// The oracle verifier pins this value; a change requires updating both places.
const initialize = createHash('sha256').update('global:initialize_escrow').digest().subarray(0, 8);
check(
  'initialize_escrow: pinned oracle discriminator',
  Buffer.from(initialize).equals(Buffer.from([243, 160, 77, 153, 11, 92, 48, 209])),
);

async function main() {
  if (process.argv.includes('--live')) {
    const rpc = process.env.SOLANA_RPC_URL ||
      (process.env.SOLANA_CLUSTER === 'mainnet-beta'
        ? 'https://api.mainnet-beta.solana.com'
        : 'https://api.devnet.solana.com');
    const connection = new Connection(rpc, 'confirmed');
    try {
      const info = await connection.getAccountInfo(PROGRAM_ID);
      check(
        `program deployed on ${rpc}`,
        Boolean(info),
        info
          ? PROGRAM_ID.toBase58()
          : `${PROGRAM_ID.toBase58()} not found — deploy contracts/solana/pabandi_escrow to this cluster or set SOLANA_ESCROW_PROGRAM_ID to the deployed program`,
      );
    } catch (error) {
      check(`program probe on ${rpc}`, false, error instanceof Error ? error.message : String(error));
    }
  }

  console.log(failures === 0 ? '\n✓ escrow instruction contract is consistent' : `\n✗ ${failures} check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
