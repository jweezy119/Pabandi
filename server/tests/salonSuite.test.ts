import { describe, expect, it, vi } from 'vitest';
import { applySalonSuite } from '../src/services/salonSuite.service';

function fakePrisma(existing: any[] = []) {
  const created: any[] = [];
  return {
    crmObjectDefinition: {
      findMany: vi.fn(async () => (created.length ? created : existing)),
      create: vi.fn(async (input: any) => {
        const object = {
          id: `obj_${created.length + 1}`,
          name: input.data.name,
          pluralName: input.data.pluralName,
          fields: input.data.fields.create.map((field: any, index: number) => ({ ...field, id: `f_${created.length + 1}_${index}` })),
        };
        created.push(object);
        return object;
      }),
    },
    $transaction: vi.fn(async (operations: Promise<any>[]) => Promise.all(operations)),
    created,
  };
}

describe('Salon & Beauty suite', () => {
  it('applies seven objects once and is idempotent on re-apply', async () => {
    const prisma = fakePrisma();
    const first = await applySalonSuite(prisma as any, 'biz_1');
    expect(first.created).toBe(7);
    expect(first.reused).toBe(0);
    expect(first.idempotent).toBe(false);
    expect(first.objects).toHaveLength(7);
    expect(first.objects.map((object) => object.pluralName)).toEqual([
      'Guests',
      'Service Menu',
      'Appointments',
      'Stylists & Chairs',
      'Bridal & Events',
      'Waitlist',
      'Reminders',
    ]);
    expect(prisma.crmObjectDefinition.create).toHaveBeenCalledTimes(7);
    const appointments = first.objects.find((object) => object.pluralName === 'Appointments');
    expect(appointments.fields.map((field: any) => field.name)).toEqual(expect.arrayContaining([
      'guest_name',
      'guest_phone',
      'service',
      'stylist',
      'chair',
      'start_at',
      'status',
      'deposit_status',
      'payment_mode',
      'ref_code',
      'recovered_by_waitlist',
    ]));

    const second = await applySalonSuite(prisma as any, 'biz_1');
    expect(second.created).toBe(0);
    expect(second.idempotent).toBe(true);
    expect(second.objects).toHaveLength(7);
    expect(prisma.crmObjectDefinition.create).toHaveBeenCalledTimes(7);
  });

  it('reuses existing suite objects without creating duplicates', async () => {
    const existing = [
      { id: 'o1', pluralName: 'Guests' },
      { id: 'o2', pluralName: 'Service Menu' },
      { id: 'o3', pluralName: 'Appointments' },
      { id: 'o4', pluralName: 'Stylists & Chairs' },
      { id: 'o5', pluralName: 'Bridal & Events' },
      { id: 'o6', pluralName: 'Waitlist' },
      { id: 'o7', pluralName: 'Reminders' },
    ];
    const prisma = fakePrisma(existing);
    const result = await applySalonSuite(prisma as any, 'biz_1');
    expect(result.created).toBe(0);
    expect(result.reused).toBe(7);
    expect(result.idempotent).toBe(true);
    expect(prisma.crmObjectDefinition.create).not.toHaveBeenCalled();
  });
});