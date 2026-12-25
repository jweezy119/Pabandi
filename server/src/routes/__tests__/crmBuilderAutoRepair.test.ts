import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => {
  const mockPrisma: any = {
    crmObjectDefinition: { findFirst: vi.fn(), create: vi.fn() },
    crmBuilderProgress: { findUnique: vi.fn(), upsert: vi.fn() },
  };
  return { mockPrisma };
});

vi.mock('../../utils/database', () => ({ prisma: mockPrisma }));
vi.mock('../../middleware/auth.middleware', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.user = { id: 'user_1', businessId: 'biz_1' };
    next();
  },
}));
vi.mock('../../middleware/crmContext.middleware', () => ({
  resolveCrmBusiness: (_req: any, _res: any, next: any) => next(),
  requireCrmContext: () => ({ businessId: 'biz_1' }),
}));
vi.mock('../../services/crmQuota.service', () => ({ assertCrmQuota: vi.fn(async () => undefined) }));

import { router } from '../crmBuilder.routes';

const EXISTING_OBJECT = {
  id: 'obj_repair_orders',
  name: 'Repair Order',
  pluralName: 'Repair Orders',
  businessId: 'biz_1',
  serviceBusinessId: 'biz_1',
  fields: [],
};

describe('Auto Repair blueprint idempotency', () => {
  let server: any;
  let baseUrl = '';

  function app() {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/crm/builder', router);
    return app;
  }

  beforeAll(async () => {
    server = app().listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.crmObjectDefinition.findFirst
      .mockResolvedValueOnce(null) // first apply: no existing object
      .mockResolvedValueOnce(EXISTING_OBJECT); // second apply: reuse it
    mockPrisma.crmObjectDefinition.create.mockResolvedValue({
      id: 'obj_repair_orders_new',
      name: 'Repair Order',
      pluralName: 'Repair Orders',
      fields: [],
    });
    mockPrisma.crmBuilderProgress.findUnique.mockResolvedValue(null);
    mockPrisma.crmBuilderProgress.upsert.mockResolvedValue({});
  });

  it('reuses the existing Repair Orders object on the second apply', async () => {
    const first = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:auto-repair/use`, {
      method: 'POST',
    });
    expect(first.status).toBe(201);
    const firstBody: any = await first.json();
    expect(firstBody.data.id).toBe('obj_repair_orders_new');
    expect(firstBody.idempotent).toBeUndefined();

    const second = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:auto-repair/use`, {
      method: 'POST',
    });
    expect(second.status).toBe(200);
    const secondBody: any = await second.json();
    expect(secondBody.idempotent).toBe(true);
    expect(secondBody.data.id).toBe('obj_repair_orders');

    expect(mockPrisma.crmObjectDefinition.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.crmObjectDefinition.findFirst).toHaveBeenCalledTimes(2);
    const payload = mockPrisma.crmObjectDefinition.create.mock.calls[0][0].data;
    expect(payload.name).toBe('Repair Order');
    expect(payload.pluralName).toBe('Repair Orders');
    expect(payload.fields.create).toHaveLength(27);
  });
});