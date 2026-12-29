import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrisma } = vi.hoisted(() => {
  const mockPrisma: any = {
    crmObjectDefinition: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    crmBuilderProgress: { findUnique: vi.fn(), upsert: vi.fn() },
    businessSettings: { findUnique: vi.fn() },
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
  fields: Array.from({ length: 27 }, (_, index) => ({
    id: `field_${index}`,
    objectId: 'obj_repair_orders',
    name: `field_${index}`,
    label: `Field ${index + 1}`,
    type: 'text',
    options: null,
    required: false,
    position: index,
  })),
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
    expect(secondBody.data.fields).toHaveLength(27);
    expect(mockPrisma.crmObjectDefinition.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        include: { fields: { orderBy: { position: 'asc' } } },
      }),
    );

    expect(mockPrisma.crmObjectDefinition.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.crmObjectDefinition.findFirst).toHaveBeenCalledTimes(2);
    const payload = mockPrisma.crmObjectDefinition.create.mock.calls[0][0].data;
    expect(payload.name).toBe('Repair Order');
    expect(payload.pluralName).toBe('Repair Orders');
    expect(payload.fields.create).toHaveLength(27);
  });

  it('reuses the existing Home Service Job object on the second apply', async () => {
    const homeObject = {
      id: 'obj_home_jobs',
      name: 'Home Service Job',
      pluralName: 'Home Service Jobs',
      fields: Array.from({ length: 29 }, (_, index) => ({
        id: `home_field_${index}`,
        objectId: 'obj_home_jobs',
        name: `home_field_${index}`,
        label: `Home field ${index + 1}`,
        type: 'text',
        options: null,
        required: false,
        position: index,
      })),
    };
    mockPrisma.crmObjectDefinition.findFirst.mockReset();
    mockPrisma.crmObjectDefinition.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(homeObject);
    mockPrisma.crmObjectDefinition.create.mockReset();
    mockPrisma.crmObjectDefinition.create.mockResolvedValue({
      id: 'obj_home_jobs_new',
      name: 'Home Service Job',
      pluralName: 'Home Service Jobs',
      fields: [],
    });

    const first = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:home-services/use`, {
      method: 'POST',
    });
    expect(first.status).toBe(201);
    const firstBody: any = await first.json();
    expect(firstBody.data.id).toBe('obj_home_jobs_new');
    expect(firstBody.idempotent).toBeUndefined();
    const homePayload = mockPrisma.crmObjectDefinition.create.mock.calls[0][0].data;
    expect(homePayload.fields.create).toHaveLength(29);

    const second = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:home-services/use`, {
      method: 'POST',
    });
    expect(second.status).toBe(200);
    const secondBody: any = await second.json();
    expect(secondBody.idempotent).toBe(true);
    expect(secondBody.data.id).toBe('obj_home_jobs');
    expect(secondBody.data.fields).toHaveLength(29);
    expect(mockPrisma.crmObjectDefinition.create).toHaveBeenCalledTimes(1);
  });

  it('reuses the existing Beauty Appointment object on the second apply', async () => {
    const salonObject = {
      id: 'obj_beauty_appointments',
      name: 'Beauty Appointment',
      pluralName: 'Beauty Appointments',
      fields: Array.from({ length: 23 }, (_, index) => ({
        id: `salon_field_${index}`,
        objectId: 'obj_beauty_appointments',
        name: `salon_field_${index}`,
        label: `Salon field ${index + 1}`,
        type: 'text',
        options: null,
        required: false,
        position: index,
      })),
    };
    mockPrisma.crmObjectDefinition.findFirst.mockReset();
    mockPrisma.crmObjectDefinition.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(salonObject);
    mockPrisma.crmObjectDefinition.create.mockReset();
    mockPrisma.crmObjectDefinition.create.mockResolvedValue({
      id: 'obj_beauty_appointments_new',
      name: 'Beauty Appointment',
      pluralName: 'Beauty Appointments',
      fields: [],
    });

    const first = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:salon/use`, {
      method: 'POST',
    });
    expect(first.status).toBe(201);
    const firstBody: any = await first.json();
    expect(firstBody.data.id).toBe('obj_beauty_appointments_new');
    expect(firstBody.idempotent).toBeUndefined();
    const salonPayload = mockPrisma.crmObjectDefinition.create.mock.calls[0][0].data;
    expect(salonPayload.fields.create).toHaveLength(23);
    expect(salonPayload.blueprintId).toBe('salon');

    const second = await fetch(`${baseUrl}/api/v1/crm/builder/templates/builtin:salon/use`, {
      method: 'POST',
    });
    expect(second.status).toBe(200);
    const secondBody: any = await second.json();
    expect(secondBody.idempotent).toBe(true);
    expect(secondBody.data.id).toBe('obj_beauty_appointments');
    expect(secondBody.data.fields).toHaveLength(23);
    expect(mockPrisma.crmObjectDefinition.create).toHaveBeenCalledTimes(1);
  });

  it('filters inactive vertical pack objects on GET /objects while keeping owner custom objects', async () => {
    const allObjects = [
      { id: 'obj_repair', name: 'Repair Order', pluralName: 'Repair Orders', blueprintId: 'auto_repair', fields: [] },
      { id: 'obj_bridal', name: 'Bridal / Event', pluralName: 'Bridal & Events', description: 'Salon & Beauty vertical object.', blueprintId: null, fields: [] },
      { id: 'obj_custom', name: 'Warranty Claim', pluralName: 'Warranty Claims', blueprintId: null, fields: [] },
    ];
    mockPrisma.crmObjectDefinition.findMany.mockResolvedValue(allObjects);
    mockPrisma.businessSettings.findUnique.mockResolvedValueOnce({
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
    });

    const filteredRes = await fetch(`${baseUrl}/api/v1/crm/builder/objects`);
    expect(filteredRes.status).toBe(200);
    const filteredBody: any = await filteredRes.json();
    expect(filteredBody.data.map((o: any) => o.id)).toEqual(['obj_repair', 'obj_custom']);

    // Multi-pack enabled ('add' mode) returns both auto_repair and salon objects
    mockPrisma.businessSettings.findUnique.mockResolvedValueOnce({
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair', 'salon'],
    });
    const multiRes = await fetch(`${baseUrl}/api/v1/crm/builder/objects`);
    const multiBody: any = await multiRes.json();
    expect(multiBody.data.map((o: any) => o.id)).toEqual(['obj_repair', 'obj_bridal', 'obj_custom']);
  });
});