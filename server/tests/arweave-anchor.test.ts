import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockUpload = vi.fn();
const mockAuthenticated = vi.fn(() => ({ upload: mockUpload }));

vi.mock('@ardrive/turbo-sdk', () => ({
  TurboFactory: {
    authenticated: (...args: any[]) => mockAuthenticated(...args),
  },
}));

vi.mock('../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const {
  buildCanonicalPaidProofPayload,
  anchorPaidProofToArweave,
  formatArweaveUrl,
  MAX_FREE_ARWEAVE_BYTES,
} = await import('../src/services/arweaveAnchor.service');

describe('arweaveAnchor.service', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ARWEAVE_ANCHOR_ENABLED;
    delete process.env.ARWEAVE_SOLANA_PRIVATE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('builds a deterministic, strictly PII-free canonical JSON payload and SHA-256 hash', () => {
    const input = {
      publicId: 'paid_abc123',
      amount: 250.5,
      currency: 'usd',
      rail: 'solana_pay',
      txHash: '5xFakeSig123',
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    };

    const a = buildCanonicalPaidProofPayload(input);
    const b = buildCanonicalPaidProofPayload(input);

    expect(a.proofHash).toBe(b.proofHash);
    expect(a.proofHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.document.currency).toBe('USD');
    expect(a.document).not.toHaveProperty('workerId');
    expect(a.document).not.toHaveProperty('email');
    expect(a.document).not.toHaveProperty('phone');
    expect(a.document).not.toHaveProperty('bookingId');
  });

  it('skips anchoring gracefully when ARWEAVE_ANCHOR_ENABLED is not true', async () => {
    const res = await anchorPaidProofToArweave({
      publicId: 'paid_disabled',
      amount: 100,
      currency: 'USD',
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    });

    expect(res.arweaveTxId).toBeNull();
    expect(res.arweaveUrl).toBeNull();
    expect(res.skippedReason).toBe('disabled');
    expect(res.proofHash).toMatch(/^[0-9a-f]{64}$/);
    expect(mockAuthenticated).not.toHaveBeenCalled();
  });

  it('skips anchoring gracefully when enabled but ARWEAVE_SOLANA_PRIVATE_KEY is missing', async () => {
    process.env.ARWEAVE_ANCHOR_ENABLED = 'true';

    const res = await anchorPaidProofToArweave({
      publicId: 'paid_nokey',
      amount: 100,
      currency: 'USD',
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    });

    expect(res.arweaveTxId).toBeNull();
    expect(res.skippedReason).toBe('missing_solana_signer_key');
    expect(mockAuthenticated).not.toHaveBeenCalled();
  });

  it('enforces the 100 KiB free-tier guard so paid storage fees are never triggered', async () => {
    process.env.ARWEAVE_ANCHOR_ENABLED = 'true';
    process.env.ARWEAVE_SOLANA_PRIVATE_KEY = 'fakeBase58SolanaKey';

    const hugeTxHash = 'x'.repeat(MAX_FREE_ARWEAVE_BYTES + 1024);
    const res = await anchorPaidProofToArweave({
      publicId: 'paid_huge',
      amount: 100,
      currency: 'USD',
      txHash: hugeTxHash,
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    });

    expect(res.arweaveTxId).toBeNull();
    expect(res.skippedReason).toBe('payload_exceeds_free_tier_limit');
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('uploads via TurboFactory Solana signer and returns arweaveTxId + arweaveUrl when enabled', async () => {
    process.env.ARWEAVE_ANCHOR_ENABLED = 'true';
    process.env.ARWEAVE_SOLANA_PRIVATE_KEY = 'fakeBase58SolanaKey';
    mockUpload.mockResolvedValueOnce({ id: 'arTxId_987654321' });

    const res = await anchorPaidProofToArweave({
      publicId: 'paid_live1',
      amount: 420,
      currency: 'USDC',
      rail: 'solana_pay',
      txHash: '5xSolanaTxHash',
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    });

    expect(mockAuthenticated).toHaveBeenCalledWith({
      privateKey: 'fakeBase58SolanaKey',
      token: 'solana',
    });
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(res.arweaveTxId).toBe('arTxId_987654321');
    expect(res.arweaveUrl).toBe('https://arweave.net/arTxId_987654321');
    expect(formatArweaveUrl(res.arweaveTxId)).toBe('https://arweave.net/arTxId_987654321');
  });

  it('does not throw when Turbo upload fails (non-blocking settlement)', async () => {
    process.env.ARWEAVE_ANCHOR_ENABLED = 'true';
    process.env.ARWEAVE_SOLANA_PRIVATE_KEY = 'fakeBase58SolanaKey';
    mockUpload.mockRejectedValueOnce(new Error('Turbo gateway timeout'));

    const res = await anchorPaidProofToArweave({
      publicId: 'paid_err1',
      amount: 99,
      currency: 'USD',
      status: 'PAID',
      issuedAt: '2026-12-06T08:00:00.000Z',
    });

    expect(res.arweaveTxId).toBeNull();
    expect(res.skippedReason).toBe('upload_error');
    expect(res.proofHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
