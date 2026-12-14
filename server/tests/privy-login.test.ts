import { describe, it, expect, vi, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../src/utils/database', () => ({ prisma: prismaMock }));

vi.mock('../src/services/trust-core.service', () => ({
  seedColdStartScore: vi.fn(async () => 50),
}));

// The real hash is ~1s at cost 12 and irrelevant to the account-resolution logic.
vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn(async () => 'hashed') },
}));

import { loginWithPrivy } from '../src/controllers/auth.controller';

function makeRes() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

function makeReq(sub: string) {
  const token = jwt.sign({ sub }, 'test-jwt-secret');
  return { body: { privyAccessToken: token } } as any;
}

const BASE_USER = {
  id: 'user-1',
  email: 'did_privy_abc@privy.pabandi.local',
  firstName: 'User',
  lastName: '',
  phone: null,
  role: 'CUSTOMER',
  walletAddress: null,
  trustScore: 700,
  verificationTier: 'BASIC',
  profileType: null,
  username: null,
  business: null,
};

describe('POST /api/v1/auth/privy (loginWithPrivy)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reuses the account created for the same Privy identity instead of trying to create it twice', async () => {
    prismaMock.user.findUnique.mockResolvedValue(BASE_USER);
    const res = makeRes();

    await loginWithPrivy(makeReq('did:privy:abc'), res, vi.fn());

    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, data: expect.objectContaining({ token: expect.any(String) }) }),
    );
  });

  it('recovers from a unique-key race on create by resolving the row that won', async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce(null) // pre-create lookup
      .mockResolvedValueOnce(BASE_USER); // post-P2002 lookup
    prismaMock.user.create.mockRejectedValueOnce(Object.assign(new Error('Unique constraint'), { code: 'P2002' }));
    const res = makeRes();

    await loginWithPrivy(makeReq('did:privy:abc'), res, vi.fn());

    expect(res.status).not.toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});
