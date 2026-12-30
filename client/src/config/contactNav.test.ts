import { describe, it, expect } from 'vitest';
import { buildContactNavGroups, resolveContactRole } from './contactNav';

const enabled = ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'];

const settings = (overrides: Record<string, unknown> = {}) => ({
  vertical: 'trades',
  enabledFeatures: { contact: enabled },
  ...overrides,
});

const allPaths = (groups: ReturnType<typeof buildContactNavGroups>) =>
  groups.flatMap((group) => group.items.map((item) => item.path));

describe('resolveContactRole', () => {
  it('maps common role spellings onto the three business roles', () => {
    expect(resolveContactRole({ role: 'owner' })).toBe('OWNER');
    expect(resolveContactRole({ role: 'COORDINATOR' })).toBe('COORDINATOR');
    expect(resolveContactRole({ role: 'technician' })).toBe('TECHNICIAN');
    expect(resolveContactRole(null, 'BUSINESS_OWNER')).toBe('OWNER');
  });
});

describe('buildContactNavGroups', () => {
  it('groups Contact OS into Workspace / Money / Grow / Build for an owner', () => {
    const groups = buildContactNavGroups(settings());
    expect(groups.map((group) => group.label)).toEqual(['Workspace', 'Money', 'Grow', 'Build']);
  });

  it('uses the vertical persona term for Work (Repair Orders / Appointments / Jobs & Dispatch)', () => {
    const jobsLabel = (vertical: string) =>
      buildContactNavGroups(settings({ vertical }))
        .flatMap((group) => group.items)
        .find((item) => item.path === '/contact/jobs')?.label;

    expect(jobsLabel('auto_repair')).toBe('Repair Orders');
    expect(jobsLabel('salon')).toBe('Appointments');
    expect(jobsLabel('trades')).toBe('Jobs & Dispatch');
  });

  it('hides modules whose feature is disabled and drops empty groups', () => {
    const groups = buildContactNavGroups(settings({ enabledFeatures: { contact: ['clients'] } }));
    const paths = allPaths(groups);
    expect(paths).toContain('/contact/clients');
    expect(paths).not.toContain('/contact/deals');
    expect(paths).not.toContain('/contact/jobs');
    expect(paths).not.toContain('/contact/invoices');
    const money = groups.find((group) => group.label === 'Money');
    expect(money?.items.map((item) => item.path)).toEqual(['/contact/trust-passport']);
  });

  it('pins Service Dispatch for coordinators and collapses Build', () => {
    const groups = buildContactNavGroups(settings(), 'COORDINATOR');
    const dispatch = groups.flatMap((group) => group.items).find((item) => item.path === '/coordinator/dispatch');
    expect(dispatch?.pinned).toBe(true);
    expect(groups.some((group) => group.label === 'Build')).toBe(false);
  });

  it('does not pin dispatch for an owner who did not opt in', () => {
    const groups = buildContactNavGroups(settings(), 'OWNER');
    const dispatch = groups.flatMap((group) => group.items).find((item) => item.path === '/coordinator/dispatch');
    expect(dispatch?.pinned).toBeFalsy();
    expect(groups.some((group) => group.label === 'Build')).toBe(true);
  });

  it('keeps technicians to work-focused items only', () => {
    const groups = buildContactNavGroups(settings(), 'TECHNICIAN');
    const paths = allPaths(groups);
    expect(paths).toEqual(expect.arrayContaining(['/contact', '/contact/clients', '/contact/jobs', '/contact/activities', '/contact/tasks']));
    expect(paths).not.toContain('/contact/deals');
    expect(paths).not.toContain('/contact/invoices');
    expect(paths).not.toContain('/contact/builder');
  });

  it('strictly isolates the 4 business verticals with zero cross-vertical leakage', () => {
    const labelsFor = (vertical: string, activeBlueprintId: string) =>
      buildContactNavGroups(
        settings({
          vertical,
          activeBlueprintId,
          enabledBlueprintIds: activeBlueprintId === 'general_crm' ? [] : [activeBlueprintId],
        }),
      ).flatMap((g) => g.items.map((i) => i.label));

    const salonLabels = labelsFor('salon', 'salon_beauty');
    expect(salonLabels).toEqual(
      expect.arrayContaining([
        'Today / Chair Board',
        'Appointments',
        'Guests',
        'Service Menu',
        'Stylists & Chairs',
        'Bridal & Events',
        'Waitlist',
        'Protected Deposits & Invoices',
        'WhatsApp Templates',
      ]),
    );
    expect(salonLabels).not.toContain('Repair Bays');
    expect(salonLabels).not.toContain('Service Dispatch');
    expect(salonLabels).not.toContain('Coordinator');
    expect(salonLabels).not.toContain('Companies');

    const repairLabels = labelsFor('auto_repair', 'auto_repair');
    expect(repairLabels).toEqual(
      expect.arrayContaining([
        'Repair Bays',
        'Repair Orders',
        'Vehicles (VIN)',
        'Service Dispatch',
        'DVI & Photos',
        'Technicians',
        'Estimates & Invoices',
        'Protected Deposits',
      ]),
    );
    expect(repairLabels).not.toContain('Today / Chair Board');
    expect(repairLabels).not.toContain('Bridal & Events');
    expect(repairLabels).not.toContain('Stylists & Chairs');
    expect(repairLabels).not.toContain('Waitlist');
    expect(repairLabels).not.toContain('Companies');

    const homeLabels = labelsFor('home_services', 'home_services');
    expect(homeLabels).toEqual(
      expect.arrayContaining([
        'Home Services Desk',
        'Properties',
        'Estimates',
        'Jobs & Projects',
        'Inspections',
        'Milestones',
        'Invoices',
        'Protected Deposits',
      ]),
    );
    expect(homeLabels).not.toContain('Repair Bays');
    expect(homeLabels).not.toContain('Bridal & Events');

    const generalLabels = labelsFor('general', 'general_crm');
    expect(generalLabels).toEqual(
      expect.arrayContaining([
        'Command Center',
        'Clients',
        'Companies',
        'Deals / Pipeline',
        'Quotes & Estimates',
        'Custom Objects / Builder',
      ]),
    );
    expect(generalLabels).not.toContain('Repair Bays');
    expect(generalLabels).not.toContain('Today / Chair Board');
  });
});