import { describe, it, expect } from 'vitest';
import {
  normalizeVerticalId,
  resolveServerRegion,
  SERVER_VERTICAL_WORKSPACES,
} from '../src/config/verticalWorkspaces';

describe('Vertical Workspace Config & Region Adapter', () => {
  it('normalizes all four vertical identifiers cleanly', () => {
    expect(normalizeVerticalId('salon')).toBe('salon_beauty');
    expect(normalizeVerticalId('salon_beauty')).toBe('salon_beauty');
    expect(normalizeVerticalId('auto_repair')).toBe('auto_repair');
    expect(normalizeVerticalId('autoshop')).toBe('auto_repair');
    expect(normalizeVerticalId('home_services')).toBe('home_services');
    expect(normalizeVerticalId('trades')).toBe('home_services');
    expect(normalizeVerticalId('general')).toBe('general_crm');
    expect(normalizeVerticalId(undefined)).toBe('general_crm');
  });

  it('resolves US/USD vs PK/PKR defaults and explicit overrides without leakage', () => {
    expect(resolveServerRegion({}, 'auto_repair')).toEqual({ country: 'US', currency: 'USD', isUS: true });
    expect(resolveServerRegion({}, 'home_services')).toEqual({ country: 'US', currency: 'USD', isUS: true });
    expect(resolveServerRegion({}, 'general_crm')).toEqual({ country: 'US', currency: 'USD', isUS: true });
    expect(resolveServerRegion({}, 'salon_beauty')).toEqual({ country: 'PK', currency: 'PKR', isUS: false });

    // Explicit US override for Salon
    expect(resolveServerRegion({ country: 'US', currency: 'USD' }, 'salon_beauty')).toEqual({
      country: 'US',
      currency: 'USD',
      isUS: true,
    });

    // Explicit PK override for Auto Repair / Home Services
    expect(resolveServerRegion({ country: 'PK', currency: 'PKR' }, 'auto_repair')).toEqual({
      country: 'PK',
      currency: 'PKR',
      isUS: false,
    });
  });

  it('defines distinct stages and cash-at-location labels for every vertical', () => {
    expect(SERVER_VERTICAL_WORKSPACES.salon_beauty.cashModeLabel).toBe('Cash at Salon');
    expect(SERVER_VERTICAL_WORKSPACES.auto_repair.cashModeLabel).toBe('Cash at Shop');
    expect(SERVER_VERTICAL_WORKSPACES.home_services.cashModeLabel).toBe('Cash at Property');
    expect(SERVER_VERTICAL_WORKSPACES.general_crm.cashModeLabel).toBe('Offline / Invoice Transfer');

    expect(SERVER_VERTICAL_WORKSPACES.auto_repair.stages).toContain('CHECKED_IN');
    expect(SERVER_VERTICAL_WORKSPACES.auto_repair.stages).toContain('READY');
    expect(SERVER_VERTICAL_WORKSPACES.home_services.stages).toContain('Walkthrough');
    expect(SERVER_VERTICAL_WORKSPACES.general_crm.stages).toContain('PROPOSAL');
  });
});
