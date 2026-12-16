import crypto from 'crypto';

/**
 * Signed, hash-chained receipts for agent actions.
 *
 * This is the accountability primitive of the harness (RFC 0001 §4.4/§5):
 * every tool call produces a receipt that says what was requested, what policy
 * decided, what happened, what was paid, and which attestation followed. Receipts
 * chain per agent, so a missing or reordered receipt is detectable, and batches
 * of receipts can be committed to a Merkle root that is anchored on-chain.
 *
 * Receipts contain hashes, never payloads: they prove integrity without becoming
 * a PII store.
 */

export type ReceiptDecision = 'allow' | 'deny' | 'require_human';

export interface ReceiptRequest {
  protocol: 'mcp' | 'a2a' | 'http';
  method: string;
  tool: string;
  /** Content hash of the arguments, e.g. `sha256:<hex>`. */
  argsHash: string;
  nonce: string;
  idempotencyKey?: string | null;
}

export interface ReceiptPolicy {
  policyId: string;
  decision: ReceiptDecision;
  spendLimitUsd?: number | null;
  spendUsedUsd?: number | null;
  requiresHuman: boolean;
}

export interface ReceiptResult {
  status: 'ok' | 'error';
  outputHash?: string | null;
  errorCode?: string | null;
}

export interface ReceiptPayment {
  scheme: 'x402';
  rail: string;
  asset: string;
  amountAtomic: string;
  txSignature?: string | null;
  settled: boolean;
}

export interface ReceiptAttestation {
  type: string;
  reference: string;
}

export interface AgentReceipt {
  v: 1;
  id: string;
  issuedAt: string;
  issuer: { id: string; kid: string };
  agent: { id: string; owner: string; passportJti?: string | null };
  request: ReceiptRequest;
  policy: ReceiptPolicy;
  result: ReceiptResult;
  payment?: ReceiptPayment | null;
  attestations?: ReceiptAttestation[];
  /** Hash of the previous receipt for this agent, or null for the first. */
  prev?: string | null;
  sig?: { alg: 'EdDSA'; value: string };
}

// ─── Canonical JSON ────────────────────────────────────────────────────────

/**
 * Deterministic JSON: object keys sorted, no whitespace, `undefined` dropped.
 *
 * Signatures must cover exactly the bytes a verifier will reconstruct, and
 * `JSON.stringify` preserves insertion order, which differs between callers.
 */
export function canonicalize(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`).join(',')}}`;
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Content hash in the `<algo>:<hex>` form used across the harness. */
export function hashPayload(value: unknown): string {
  const canonical = typeof value === 'string' ? value : canonicalize(value);
  return `sha256:${sha256Hex(canonical)}`;
}

// ─── Keys ─────────────────────────────────────────────────────────────────

/**
 * Ed25519 private key (PKCS#8 PEM) used by the harness to sign receipts.
 *
 * No development fallback: a hardcoded key would make every receipt in dev
 * verifiable by anyone, and the failure would look like success.
 */
export function requireReceiptPrivateKey(): string {
  const raw = process.env.AGENT_RECEIPT_PRIVATE_KEY?.trim();
  if (!raw) {
    throw new Error(
      'AGENT_RECEIPT_PRIVATE_KEY is not set. Generate an Ed25519 key with: ' +
        'openssl genpkey -algorithm ED25519 -out receipt-key.pem',
    );
  }
  // PEM in an env var: accept literal \n as well as real newlines.
  return raw.includes('\\n') && !raw.includes('\n') ? raw.replace(/\\n/g, '\n') : raw;
}

/** Public half of the receipt key, for local verification and the JWKS. */
export function receiptPublicKeyPem(): string {
  return crypto
    .createPublicKey(requireReceiptPrivateKey())
    .export({ type: 'spki', format: 'pem' })
    .toString();
}

export interface ReceiptPublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  use: 'sig';
  alg: 'EdDSA';
  kid: 'pabandi-harness-1';
}

/** Public Ed25519 JWK (`kid: pabandi-harness-1`) for /.well-known/pabandi-keys.json. */
export function receiptPublicJwk(): ReceiptPublicJwk {
  const exported = crypto
    .createPublicKey(requireReceiptPrivateKey())
    .export({ format: 'jwk' }) as { x?: string };
  if (!exported.x) {
    throw new Error('AGENT_RECEIPT_PRIVATE_KEY did not export an Ed25519 public coordinate');
  }
  return {
    kty: 'OKP',
    crv: 'Ed25519',
    x: exported.x,
    use: 'sig',
    alg: 'EdDSA',
    kid: 'pabandi-harness-1',
  };
}

// ─── Signing ──────────────────────────────────────────────────────────────

function signingPayload(receipt: AgentReceipt): string {
  const { sig: _sig, ...unsigned } = receipt;
  return canonicalize(unsigned);
}

export function signReceipt(receipt: AgentReceipt, privateKeyPem?: string): AgentReceipt {
  const key = privateKeyPem ?? requireReceiptPrivateKey();
  const value = crypto
    .sign(null, Buffer.from(signingPayload(receipt), 'utf8'), key)
    .toString('base64url');
  return { ...receipt, sig: { alg: 'EdDSA', value } };
}

export function verifyReceipt(receipt: AgentReceipt, publicKeyPem: string): boolean {
  if (!receipt.sig || receipt.sig.alg !== 'EdDSA') return false;
  try {
    return crypto.verify(
      null,
      Buffer.from(signingPayload(receipt), 'utf8'),
      publicKeyPem,
      Buffer.from(receipt.sig.value, 'base64url'),
    );
  } catch {
    return false;
  }
}

// ─── Construction and chaining ────────────────────────────────────────────

export function buildReceipt(
  input: Omit<AgentReceipt, 'v' | 'id' | 'issuedAt' | 'sig'> & { id?: string; issuedAt?: string },
): AgentReceipt {
  return {
    v: 1,
    id: input.id ?? `rcpt_${crypto.randomUUID()}`,
    issuedAt: input.issuedAt ?? new Date().toISOString(),
    issuer: input.issuer,
    agent: input.agent,
    request: input.request,
    policy: input.policy,
    result: input.result,
    payment: input.payment ?? null,
    attestations: input.attestations ?? [],
    prev: input.prev ?? null,
  };
}

/** A receipt's identity for chaining includes its signature. */
export function receiptDigest(receipt: AgentReceipt): string {
  return hashPayload(receipt);
}

/** Set `prev` to the previous receipt's digest. Sign afterwards. */
export function chainReceipt(receipt: AgentReceipt, previous: AgentReceipt | null): AgentReceipt {
  return { ...receipt, prev: previous ? receiptDigest(previous) : null };
}

export interface ChainVerification {
  valid: boolean;
  brokenAt?: number;
  reason?: string;
}

/** Verify every signature and every `prev` link, in order. */
export function verifyReceiptChain(receipts: AgentReceipt[], publicKeyPem: string): ChainVerification {
  for (let index = 0; index < receipts.length; index += 1) {
    const receipt = receipts[index];
    if (!verifyReceipt(receipt, publicKeyPem)) {
      return { valid: false, brokenAt: index, reason: 'invalid signature' };
    }
    const expectedPrev = index === 0 ? null : receiptDigest(receipts[index - 1]);
    if ((receipt.prev ?? null) !== expectedPrev) {
      return { valid: false, brokenAt: index, reason: 'broken chain link' };
    }
  }
  return { valid: true };
}

// ─── Merkle batching ─────────────────────────────────────────────────────

/**
 * Merkle tree over receipt digests, so one on-chain root commits to a batch.
 *
 * Leaves and nodes are domain-separated (0x00 / 0x01 prefix) to prevent a
 * second-preimage attack where an internal node is presented as a leaf.
 */
function leafHash(digest: string): Buffer {
  const hex = digest.startsWith('sha256:') ? digest.slice(7) : digest;
  return crypto.createHash('sha256').update(Buffer.concat([Buffer.from([0]), Buffer.from(hex, 'hex')])).digest();
}

function nodeHash(left: Buffer, right: Buffer): Buffer {
  return crypto.createHash('sha256').update(Buffer.concat([Buffer.from([1]), left, right])).digest();
}

export interface MerkleProof {
  root: string;
  proof: Array<{ hash: string; left: boolean }>;
}

export function merkleRoot(digests: string[]): string {
  if (digests.length === 0) return sha256Hex(Buffer.from([0]));
  let level = digests.map(leafHash);
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      next.push(nodeHash(left, right));
    }
    level = next;
  }
  return level[0].toString('hex');
}

export function merkleProof(digests: string[], index: number): MerkleProof {
  if (index < 0 || index >= digests.length) throw new Error('index out of range');
  let level = digests.map(leafHash);
  const proof: MerkleProof['proof'] = [];
  let position = index;

  while (level.length > 1) {
    const siblingIndex = position % 2 === 0 ? position + 1 : position - 1;
    const sibling = siblingIndex < level.length ? level[siblingIndex] : level[position];
    proof.push({ hash: sibling.toString('hex'), left: position % 2 === 1 });

    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      next.push(nodeHash(left, right));
    }
    level = next;
    position = Math.floor(position / 2);
  }

  return { root: level[0].toString('hex'), proof };
}

export function verifyMerkleProof(digest: string, proof: MerkleProof): boolean {
  let current = leafHash(digest);
  for (const step of proof.proof) {
    const sibling = Buffer.from(step.hash, 'hex');
    current = step.left ? nodeHash(sibling, current) : nodeHash(current, sibling);
  }
  return current.toString('hex') === proof.root;
}
