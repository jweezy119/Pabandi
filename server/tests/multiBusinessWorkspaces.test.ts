import { describe, expect, it, vi } from 'vitest';
import {
  provisionWorkspaceBlueprint,
  resolveWorkspaceType,
  workspacePathForVertical,
} from '../src/services/workspaceProvisioner.service';

describe('Multi-business workspace provisioner (4 canonical verticals)', () => {
  it('resolves all 4 workspace types to their specialized routes and categories', () => {
    expect(resolveWorkspaceType('salon_beauty')).toMatchObject({
      typeKey: 'salon_beauty',
      vertical: 'salon',
      activeBlueprintId: 'salon_beauty',
      enabledBlueprintIds: ['salon_beauty'],
      workspacePath: '/contact/salon',
    });

    expect(resolveWorkspaceType('auto_repair')).toMatchObject({
      typeKey: 'auto_repair',
      vertical: 'auto_repair',
      activeBlueprintId: 'auto_repair',
      enabledBlueprintIds: ['auto_repair'],
      workspacePath: '/auto-repair',
    });

    expect(resolveWorkspaceType('home_services')).toMatchObject({
      typeKey: 'home_services',
      vertical: 'home_services',
      activeBlueprintId: 'home_services',
      enabledBlueprintIds: ['home_services'],
      workspacePath: '/contact/home-services',
    });

    expect(resolveWorkspaceType('general_crm')).toMatchObject({
      typeKey: 'general_crm',
      vertical: 'general',
      activeBlueprintId: 'general_crm',
      enabledBlueprintIds: [],
      workspacePath: '/contact',
    });

    expect(workspacePathForVertical('salon')).toBe('/contact/salon');
    expect(workspacePathForVertical('auto_repair')).toBe('/auto-repair');
    expect(workspacePathForVertical('home_services')).toBe('/contact/home-services');
    expect(workspacePathForVertical('general')).toBe('/contact');
  });

  it('provisions Auto Repair and Home Services objects idempotently without creating dummy records', async () => {
    const created: any[] = [];
    const fakePrisma = {
      crmObjectDefinition: {
        findFirst: vi.fn(async ({ where }: any) =>
          created.find((o) => o.pluralName === where.pluralName) || null,
        ),
        create: vi.fn(async ({ data }: any) => {
          const obj = { id: `obj_${created.length + 1}`, ...data };
          created.push(obj);
          return obj;
        }),
      },
    };

    const firstAuto = await provisionWorkspaceBlueprint(
      fakePrisma,
      'biz_auto',
      resolveWorkspaceType('auto_repair'),
    );
    expect(firstAuto.idempotent).toBe(false);
    expect(created).toHaveLength(1);
    expect(created[0].blueprintId).toBe('auto_repair');
    expect(created[0].fields.create).toHaveLength(27);

    const secondAuto = await provisionWorkspaceBlueprint(
      fakePrisma,
      'biz_auto',
      resolveWorkspaceType('auto_repair'),
    );
    expect(secondAuto.idempotent).toBe(true);
    expect(created).toHaveLength(1);

    const firstHome = await provisionWorkspaceBlueprint(
      fakePrisma,
      'biz_home',
      resolveWorkspaceType('home_services'),
    );
    expect(firstHome.idempotent).toBe(false);
    expect(created).toHaveLength(2);
    expect(created[1].blueprintId).toBe('home_services');
    expect(created[1].fields.create).toHaveLength(29);
  });
});
