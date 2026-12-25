import crypto from 'crypto';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => {
  const mockPrisma: any = {
    crmChannelSecret: { findUnique: vi.fn() },
    channelMessage: { create: vi.fn() },
    crmIngestDelivery: { create: vi.fn() },
    crmActivity: { create: vi.fn() },
  };
  return { mockPrisma };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../../middleware/auth.middleware', () => ({
  authenticate: (_req: any, _res: any, next: any) => next(),
}));
vi.mock('../../services/channelSync.service', () => ({
  syncMailAccount: vi.fn(),
  syncCalendarAccount: vi.fn(),
}));
vi.mock('../../services/email.service', () => ({ sendEmail: vi.fn() }));
vi.mock('../../services/oauthAccount.service', () => ({
  buildAuthUrl: vi.fn(),
  completeOAuth: vi.fn(),
  publicAccount: vi.fn(),
  syncOAuthAccount: vi.fn(),
  verifyState: vi.fn(),
}));

import { router } from '../channels.routes';

const SECRET = 'test-ingest-secret';
const BODY = '{"businessId":"biz_1","customerId":"client_1","channel":"EMAIL","body":"hello"}';

function sign(raw: string, timestamp: number | string, secret = SECRET) {
  return {
    timestamp: String(timestamp),
    signature: crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex'),
  };
}

function app() {
  const app = express();
  app.use(
    express.json({
      verify: (req: any, _res, buf: Buffer) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use('/api/v1/channels', router);
  return app;
}

describe('POST /api/v1/channels/ingest signature handling', () => {
  let server: any;
  let baseUrl = '';

  beforeAll(async () => {
    server = app().listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CHANNEL_INGEST_SECRET', SECRET);
    mockPrisma.crmChannelSecret.findUnique.mockResolvedValue(null);
    mockPrisma.channelMessage.create.mockResolvedValue({ id: 'msg_1' });
    mockPrisma.crmIngestDelivery.create.mockResolvedValue({ id: 'deliv_1' });
  });

  async function post(raw: string, headers: Record<string, string>) {
    return fetch(`${baseUrl}/api/v1/channels/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: raw,
    });
  }

  it('accepts a valid timestamped signature within five minutes', async () => {
    const now = Math.floor(Date.now() / 1000);
    const { signature, timestamp } = sign(BODY, now);

    const res = await post(BODY, { 'x-pabandi-signature': signature, 'x-pabandi-timestamp': timestamp });
    expect(res.status).toBe(201);
    expect(mockPrisma.channelMessage.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.crmIngestDelivery.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ source: 'webhook', status: 'DELIVERED' }) }),
    );
  });

  it('rejects a timestamp older than five minutes', async () => {
    const stale = Math.floor(Date.now() / 1000) - 301;
    const { signature, timestamp } = sign(BODY, stale);

    const res = await post(BODY, { 'x-pabandi-signature': signature, 'x-pabandi-timestamp': timestamp });
    expect(res.status).toBe(401);
    expect((await res.text()).toLowerCase()).toContain('timestamp');
    expect(mockPrisma.channelMessage.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid signature', async () => {
    const now = Math.floor(Date.now() / 1000);
    const { timestamp } = sign(BODY, now);
    const signature = crypto.createHmac('sha256', 'wrong-secret').update(`${timestamp}.${BODY}`).digest('hex');

    const res = await post(BODY, { 'x-pabandi-signature': signature, 'x-pabandi-timestamp': String(timestamp) });
    expect(res.status).toBe(401);
    expect(mockPrisma.channelMessage.create).not.toHaveBeenCalled();
  });

  it('rejects a body-only signature when a timestamp is present', async () => {
    const now = Math.floor(Date.now() / 1000);
    const signature = crypto.createHmac('sha256', SECRET).update(BODY).digest('hex');

    const res = await post(BODY, { 'x-pabandi-signature': signature, 'x-pabandi-timestamp': String(now) });
    expect(res.status).toBe(401);
    expect(mockPrisma.channelMessage.create).not.toHaveBeenCalled();
  });

  it('accepts a legacy body-only signature when no timestamp is supplied', async () => {
    const signature = crypto.createHmac('sha256', SECRET).update(BODY).digest('hex');

    const res = await post(BODY, { 'x-pabandi-signature': signature });
    expect(res.status).toBe(201);
    expect(mockPrisma.channelMessage.create).toHaveBeenCalledTimes(1);
  });
});