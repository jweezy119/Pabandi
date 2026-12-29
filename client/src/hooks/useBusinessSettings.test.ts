import { beforeEach, describe, expect, it } from 'vitest';
import { useBusinessSettings } from './useBusinessSettings';

describe('useBusinessSettings pack isolation & cross-device hydration', () => {
  beforeEach(() => {
    useBusinessSettings.setState({
      settings: {
        vertical: null,
        enabledModules: ['contact'],
        enabledFeatures: {
          contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
        },
        customFields: {},
        pipelineStages: [],
        dashboardLayout: [],
        hideAdvancedByDefault: true,
        hasCompletedSetup: false,
      },
    });
  });

  it('hydrates activeBlueprintId and enabledBlueprintIds from server settings on a fresh device', () => {
    useBusinessSettings.getState().hydrateFromServer({
      businessId: 'biz_42',
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
    });

    const { settings } = useBusinessSettings.getState();
    expect(settings.businessId).toBe('biz_42');
    expect(settings.vertical).toBe('auto_repair');
    expect(settings.activeBlueprintId).toBe('auto_repair');
    expect(settings.enabledBlueprintIds).toEqual(['auto_repair']);
    expect(settings.hasCompletedSetup).toBe(true);
    expect(settings.enabledFeatures.contact).toContain('jobs');
  });

  it('does not overwrite an existing local pack when server returns unconfigured/general settings', () => {
    useBusinessSettings.getState().applyBlueprintPack('salon', 'replace');
    useBusinessSettings.getState().hydrateFromServer({
      businessId: 'biz_99',
      vertical: 'general',
      activeBlueprintId: null,
      enabledBlueprintIds: [],
    });

    const { settings } = useBusinessSettings.getState();
    expect(settings.businessId).toBe('biz_99');
    expect(settings.activeBlueprintId).toBe('salon');
    expect(settings.enabledBlueprintIds).toEqual(['salon']);
  });

  it('supports adding a second pack without dropping the first pack', () => {
    useBusinessSettings.getState().applyBlueprintPack('auto_repair', 'replace');
    useBusinessSettings.getState().applyBlueprintPack('salon', 'add');

    const { settings } = useBusinessSettings.getState();
    expect(settings.enabledBlueprintIds).toEqual(['auto_repair', 'salon']);
    expect(settings.activeBlueprintId).toBe('salon');
  });
});
