import { describe, it, expect, beforeAll, afterAll } from 'vitest';

/**
 * Property OS data layer against a real database.
 *
 * The important properties are scoping (one manager cannot read another's
 * rows) and the dashboard/summary aggregates being derived from stored rows
 * rather than invented numbers.
 */

function assertIsolatedDatabase() {
  const url = process.env.DATABASE_URL || '';
  let name = '';
  try {
    name = new URL(url).pathname.replace(/^\//, '');
  } catch {
    /* handled below */
  }
  if (!/test|integration|ci/i.test(name)) {
    throw new Error(
      `Refusing to run integration tests against database "${name || '<unknown>'}". ` +
        'Point DATABASE_URL at a disposable database.',
    );
  }
  return name;
}

const SCOPE = `property_test_${Date.now()}`;
let prisma: any;
let service: typeof import('../src/services/propertyManager.service').propertyManagerService;
let user: any;
let otherUser: any;

beforeAll(async () => {
  assertIsolatedDatabase();
  ({ prisma } = await import('../src/utils/database'));
  ({ propertyManagerService: service } = await import('../src/services/propertyManager.service'));

  user = await prisma.user.create({
    data: { email: `${SCOPE}_a@example.com`, passwordHash: 'x', firstName: 'Prop', lastName: 'Manager' },
  });
  otherUser = await prisma.user.create({
    data: { email: `${SCOPE}_b@example.com`, passwordHash: 'x', firstName: 'Other', lastName: 'Manager' },
  });
});

afterAll(async () => {
  const ids = [user?.id, otherUser?.id].filter(Boolean);
  if (ids.length) {
    // The profile has no User relation, so it does not cascade from the user.
    await prisma.propertyManagerProfile.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.$disconnect();
});

describe('Property OS', () => {
  it('runs the manager lifecycle and aggregates real rows', async () => {
    const enrolled = await service.enroll(user.id, {
      companyName: 'Karachi Homes',
      slug: `${SCOPE}-portal`,
      screeningEnabled: true,
    });
    expect(enrolled.companyName).toBe('Karachi Homes');

    const property = await service.createProperty(user.id, {
      title: 'Clifton Apartments',
      city: 'Karachi',
      unitCount: 4,
      rentAmount: 1500,
    });
    expect(property.managerId).toBe(enrolled.id);

    const tenant = await service.createTenant(user.id, {
      firstName: 'Ayesha',
      lastName: 'Khan',
      email: `${SCOPE}_tenant@example.com`,
      propertyId: property.id,
    });

    const lease = await service.createLease(user.id, {
      propertyId: property.id,
      tenantId: tenant.id,
      tenantName: 'Ayesha Khan',
      tenantEmail: tenant.email,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      rentAmount: 1500,
      depositAmount: 3000,
      status: 'ACTIVE',
    });

    const ticket = await service.createMaintenance(user.id, {
      propertyId: property.id,
      tenantId: tenant.id,
      title: 'Leaking tap',
      priority: 'HIGH',
    });

    const dashboard = await service.dashboard(user.id);
    expect(dashboard.leases).toHaveLength(1);
    expect(dashboard.leases[0].monthlyRent).toBe(1500);
    expect(dashboard.tenants).toHaveLength(1);
    expect(dashboard.maintenance).toHaveLength(1);
    expect(dashboard.stats).toMatchObject({
      activeLeases: 1,
      totalDepositHeld: 3000,
      openMaintenance: 1,
      occupied: 0,
      vacant: 4,
    });

    // The rent payment is the only revenue source; a completed ticket with a
    // cost is the only expense source.
    const profile = await service.getProfile(user.id);
    await prisma.propertyRentPayment.create({
      data: {
        managerId: profile.id,
        propertyId: property.id,
        tenantId: tenant.id,
        leaseId: lease.id,
        amount: 1500,
        status: 'PAID',
      },
    });
    await service.updateMaintenance(user.id, ticket.id, { status: 'COMPLETED', cost: 200 });

    const summary = await service.financialSummary(user.id, 'month');
    expect(summary.totalRevenue).toBe(1500);
    expect(summary.totalExpenses).toBe(200);
    expect(summary.netIncome).toBe(1300);
    expect(summary.paymentCount).toBe(1);

    const dispatched = await service.dispatchContractor(user.id, ticket.id, {
      contractorName: 'Fixit Co',
      estimatedCost: 250,
      scopeOfWork: 'Replace washer',
    });
    expect(dispatched.ticket.status).toBe('DISPATCHED');
    expect(dispatched.ticket.contractor).toBe('Fixit Co');

    const activity = await service.listActivity(user.id);
    expect(activity.some((a: any) => a.kind === 'CONTRACTOR_DISPATCHED')).toBe(true);
  }, 30_000);

  it("does not read another manager's tenant", async () => {
    await service.enroll(otherUser.id, { companyName: 'Other Homes' });
    const mine = await service.createTenant(user.id, {
      firstName: 'Mine',
      lastName: 'Only',
      email: `${SCOPE}_mine@example.com`,
    });

    await expect(service.getTenant(otherUser.id, mine.id)).rejects.toThrow(/not found/i);
    await expect(service.updateLease(otherUser.id, 'nonexistent', {})).rejects.toThrow(/not found/i);
  }, 30_000);
});
