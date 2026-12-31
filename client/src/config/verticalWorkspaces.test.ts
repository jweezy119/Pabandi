import { describe, it, expect } from 'vitest';
import {
  VERTICAL_WORKSPACES,
  getVerticalWorkspaceConfig,
  formatWorkspaceMoney,
  resolveWorkspaceRegion,
} from './verticalWorkspaces';

describe('Client Vertical Workspace Registry', () => {
  it('provides 4 core KPIs and strictly isolated dock groups for every vertical', () => {
    const ids = ['salon_beauty', 'auto_repair', 'home_services', 'general_crm'] as const;
    for (const id of ids) {
      const cfg = VERTICAL_WORKSPACES[id];
      const simpleKpis = cfg.kpis.filter((k) => !k.advancedOnly);
      expect(simpleKpis.length).toBe(4);
      expect(cfg.dockGroups.length).toBeGreaterThanOrEqual(4);
    }

    // Strict isolation: Salon hides Auto Repair; Auto Repair hides Salon Bridal/Waitlist
    const salonLabels = VERTICAL_WORKSPACES.salon_beauty.dockGroups.flatMap((g) => g.items.map((i) => i.label)).join('|');
    expect(salonLabels).not.toMatch(/Repair Bays|Vehicles \(VIN\)|DVI & Photos/i);

    const autoLabels = VERTICAL_WORKSPACES.auto_repair.dockGroups.flatMap((g) => g.items.map((i) => i.label)).join('|');
    expect(autoLabels).not.toMatch(/Bridal|Waitlist|Chair Board|Stylists/i);

    const homeLabels = VERTICAL_WORKSPACES.home_services.dockGroups.flatMap((g) => g.items.map((i) => i.label)).join('|');
    expect(homeLabels).not.toMatch(/Bridal|Waitlist|Repair Bays|VIN/i);
  });

  it('formats USD and PKR cleanly and resolves region', () => {
    expect(formatWorkspaceMoney(125, 'USD')).toBe('$125');
    expect(formatWorkspaceMoney(125.5, 'USD')).toBe('$125.50');
    expect(formatWorkspaceMoney(3500, 'PKR')).toBe('PKR 3,500');
    expect(resolveWorkspaceRegion({ country: 'US' }).currency).toBe('USD');
    expect(resolveWorkspaceRegion({ country: 'PK' }).currency).toBe('PKR');
    expect(getVerticalWorkspaceConfig('auto_repair').id).toBe('auto_repair');
  });
});
