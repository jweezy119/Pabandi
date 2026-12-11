import { describe, it, expect, afterEach } from 'vitest';
import crypto from 'crypto';
import {
  buildReceipt,
  canonicalize,
  chainReceipt,
  hashPayload,
  merkleProof,
  merkleRoot,
  receiptDigest,
  requireReceiptPrivateKey,
  signReceipt,
  verifyMerkleProof,
  verifyReceipt,
  verifyReceiptChain,
  type AgentReceipt,
} from '../src/services/agentReceipts.service';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

function makeReceipt(overrides: Partial<AgentReceipt> = {}): AgentReceipt {
  return buildReceipt({
    id: 'rcpt_test',
    issuedAt: '2026-12-11T00:00:00.000Z',
    issuer: { id: 'did:web:api.pabandi.com', kid: 'harness-1' },
    agent: { id: 'agt_1', owner: 'usr_1', passportJti: 'vc_1' },
    request: {
      protocol: 'mcp',
      method: 'tools/call',
      tool: 'pabandi_create_booking',
      argsHash: 'sha256:aaaa',
      nonce: 'nonce-1',
      idempotencyKey: 'idem-1',
    },
    policy: { policyId: 'pol_1', decision: 'allow', spendLimitUsd: 100, spendUsedUsd: 12.5, requiresHuman: false },
    result: { status: 'ok', outputHash: 'sha256:bbbb', errorCode: null },
    payment: { scheme: 'x402', rail: 'solana-mainnet', asset: 'USDC', amountAtomic: '1000', txSignature: 'sig', settled: true },
    ...overrides,
  });
}

const originalKey = process.env.AGENT_RECEIPT_PRIVATE_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
  else process.env.AGENT_RECEIPT_PRIVATE_KEY = originalKey;
});

describe('canonical JSON', () => {
  it('sorts keys, drops undefined and keeps arrays ordered', () => {
    expect(canonicalize({ b: 1, a: { d: 2, c: undefined, e: [3, 4] } })).toBe(
      '{"a":{"d":2,"e":[3,4]},"b":1}',
    );
  });

  it('is stable regardless of insertion order', () => {
    expect(canonicalize({ x: 1, y: 2 })).toBe(canonicalize({ y: 2, x: 1 }));
  });
});

describe('receipt signing', () => {
  it('signs and verifies', () => {
    const signed = signReceipt(makeReceipt(), privateKey);
    expect(signed.sig?.alg).toBe('EdDSA');
    expect(verifyReceipt(signed, publicKey)).toBe(true);
  });

  it('rejects a tampered receipt', () => {
    const signed = signReceipt(makeReceipt(), privateKey);
    const tampered: AgentReceipt = { ...signed, result: { status: 'error', errorCode: 'FORGED' } };
    expect(verifyReceipt(tampered, publicKey)).toBe(false);
  });

  it('rejects a receipt signed by a different key', () => {
    const other = crypto.generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const signed = signReceipt(makeReceipt(), other.privateKey);
    expect(verifyReceipt(signed, publicKey)).toBe(false);
  });

  it('refuses to sign without a configured key', () => {
    delete process.env.AGENT_RECEIPT_PRIVATE_KEY;
    expect(() => requireReceiptPrivateKey()).toThrow(/AGENT_RECEIPT_PRIVATE_KEY/);
  });
});

describe('receipt chains', () => {
  it('links receipts by the previous receipt digest', () => {
    const first = signReceipt(makeReceipt({ id: 'rcpt_1' }), privateKey);
    const second = signReceipt(
      chainReceipt(makeReceipt({ id: 'rcpt_2', request: { ...makeReceipt().request, nonce: 'n2' } }), first),
      privateKey,
    );
    const third = signReceipt(
      chainReceipt(makeReceipt({ id: 'rcpt_3', request: { ...makeReceipt().request, nonce: 'n3' } }), second),
      privateKey,
    );

    expect(second.prev).toBe(receiptDigest(first));
    expect(verifyReceiptChain([first, second, third], publicKey)).toEqual({ valid: true });
  });

  it('detects a broken link', () => {
    const first = signReceipt(makeReceipt({ id: 'rcpt_1' }), privateKey);
    const second = signReceipt(
      chainReceipt(makeReceipt({ id: 'rcpt_2', request: { ...makeReceipt().request, nonce: 'n2' } }), first),
      privateKey,
    );
    const result = verifyReceiptChain([first, second].slice(1), publicKey);
    expect(result.valid).toBe(false);
    expect(result.brokenAt).toBe(0);

    // Re-sign so the signature is valid and only the chain link is wrong.
    const tamperedPrev = signReceipt({ ...second, prev: 'sha256:deadbeef' }, privateKey);
    const broken = verifyReceiptChain([first, tamperedPrev], publicKey);
    expect(broken).toMatchObject({ valid: false, brokenAt: 1, reason: 'broken chain link' });
  });
});

describe('merkle batching', () => {
  const digests = ['sha256:01', 'sha256:02', 'sha256:03', 'sha256:04', 'sha256:05'].map((d) =>
    hashPayload(d),
  );

  it('is deterministic and changes with the leaves', () => {
    expect(merkleRoot(digests)).toBe(merkleRoot([...digests]));
    expect(merkleRoot(digests)).not.toBe(merkleRoot(digests.slice(0, 4)));
  });

  it('verifies every inclusion proof', () => {
    const root = merkleRoot(digests);
    digests.forEach((digest, index) => {
      const proof = merkleProof(digests, index);
      expect(proof.root).toBe(root);
      expect(verifyMerkleProof(digest, proof)).toBe(true);
    });
  });

  it('rejects a proof for a different leaf', () => {
    const proof = merkleProof(digests, 2);
    expect(verifyMerkleProof(hashPayload('sha256:99'), proof)).toBe(false);
  });

  it('handles single and empty batches', () => {
    const one = [hashPayload('only')];
    expect(verifyMerkleProof(one[0], merkleProof(one, 0))).toBe(true);
    expect(merkleRoot([])).toBe(
      crypto.createHash('sha256').update(Buffer.from([0])).digest('hex'),
    );
  });
});
