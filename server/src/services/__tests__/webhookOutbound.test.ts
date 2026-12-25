import crypto from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma, mockAxiosPost } = vi.hoisted(() => {
  const mockPrisma: any = {};
  return { mockPrisma, mockAxiosPost: vi.fn() };
});

vi.mock('axios', () => ({ default: { post: mockAxiosPost } }));
vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));

import { webhookService } from '../webhook.service';

describe('outbound webhook signing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxiosPost.mockResolvedValue({ data: {} });
    mockPrisma.webhookEndpoint = {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'endpoint_1',
          businessId: 'biz_1',
          targetUrl: 'https://example.com/hook',
          subscribedEvents: ['*'],
          signingSecret: 'whsec_test',
          isActive: true,
        },
      ]),
    };
  });

  it('sends x-pabandi-timestamp and a signature over timestamp.body', async () => {
    await webhookService.dispatch('reservation.created', 'biz_1', { id: 'r1' });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockAxiosPost).toHaveBeenCalledTimes(1);
    const [url, body, config] = mockAxiosPost.mock.calls[0];
    expect(url).toBe('https://example.com/hook');

    const timestamp = String(config.headers['x-pabandi-timestamp']);
    expect(/^\d+$/.test(timestamp)).toBe(true);
    const expected = crypto
      .createHmac('sha256', 'whsec_test')
      .update(`${timestamp}.${body}`)
      .digest('hex');
    expect(config.headers['x-pabandi-signature']).toBe(expected);
  });
});