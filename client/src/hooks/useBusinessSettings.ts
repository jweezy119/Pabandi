import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Which features each kind of business gets.
 *
 * WHY THESE CHANGED
 * The presets were missing the feature each vertical exists to use. A salon could
 * not book an appointment, because jobs were not enabled — and jobs are how a salon
 * delivers a service. Logistics had no jobs either, which is the one thing a
 * logistics business does; FreightOS lists them from /crm/jobs, so its primary
 * screen was gated off in the CRM that owns the data.
 *
 * Nothing announced this. FeatureGate silently redirects a disabled route to
 * /contact, and the sidebar filters the same list, so both agreed the feature did
 * not exist. There was no "deals are off for your business type" anywhere.
 *
 * The rule applied below: every preset keeps the core set — clients, deals,
 * invoices, activities — because those are true of any business. Anything that
 * delivers a booked service also gets jobs and tasks, because a job without a task
 * list is half a workflow. `reliability` stays where it was: it is a trust feature,
 * and a business that has not opted into reputation scoring should not have a
 * score shown about its customers.
 *
 * A preset should still be a choice. If someone genuinely does not want deals, the
 * Modules settings screen is where that is decided — not silently at signup.
 */
/**
 * The account's business settings, persisted.
 *
 * THIS STORE MUST STAY PERSISTED
 * ------------------------------
 * `vertical` and `hasCompletedSetup` are what answer "has this account been
 * through setup?". As a plain store they reset to null/false on every page
 * load, and ContactOSPage redirected to /contact/setup on exactly that
 * condition — so every load of /contact, for an account that had already
 * enrolled, was sent to the setup wizard. Because the redirect was `replace`,
 * the requested URL was destroyed too, so Back landed on whatever came before:
 * usually the marketing homepage.
 *
 * DashboardLayout also gates the sidebar on `enabledFeatures`, so a reset store
 * silently disagreed with the menus about which features the account has.
 *
 * If persistence is ever removed, ContactOSPage must not fall back to reading
 * these flags on their own — see the comment there.
 */
interface BusinessSettings {
  businessId?: string | null;
  businessName?: string | null;
  vertical: string | null;
  activeBlueprintId?: string | null;
  enabledBlueprintIds?: string[];
  activePacks?: string[];
  enabledModules: string[];
  enabledFeatures: Record<string, string[]>;
  customFields: Record<string, any>;
  pipelineStages: any[];
  dashboardLayout: any[];
  hideAdvancedByDefault: boolean;
  hasCompletedSetup: boolean;
}

interface SettingsStore {
  settings: BusinessSettings;
  setSettings: (settings: BusinessSettings) => void;
  setVertical: (vertical: string) => void;
  applyBlueprintPack: (blueprintId: string, mode?: 'replace' | 'add', serverEnabled?: string[]) => void;
  activateWorkspace: (workspace: {
    id: string;
    name?: string | null;
    vertical?: string | null;
    activeBlueprintId?: string | null;
    enabledBlueprintIds?: string[] | null;
  }) => void;
  hydrateFromServer: (remote: Record<string, any> | null | undefined) => void;
  toggleModule: (moduleId: string) => void;
  toggleFeature: (moduleId: string, featureId: string) => void;
  applyPreset: (vertical: string) => void;
  markSetupComplete: () => void;
}

export const VERTICAL_PRESETS: Record<string, {
  label: string;
  modules: string[];
  features: Record<string, string[]>;
  pipelineStages: string[];
}> = {
  auto_repair: {
    label: 'Auto Repair & Mechanic Shop',
    modules: ['contact', 'booking'],
    features: {
      contact: ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'],
      booking: ['services', 'availability'],
    },
    pipelineStages: ['CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL', 'IN_PROGRESS', 'READY'],
  },
  salon: {
    label: 'Salon / Beauty',
    modules: ['contact', 'booking'],
    features: {
      // 'jobs' added: a booked appointment IS a job. Without it this preset gave a
      // salon owner no way to schedule the thing they sell, and /contact/jobs
      // redirected to /contact with no explanation.
      // 'team' added: /contact/team and /contact/team/:id are FeatureGate'd on it
      // and no preset enabled it, so the staff roster was unreachable for every
      // account — including the people jobs get assigned to.
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Inquiry', 'Booked', 'Completed', 'Repeat VIP'],
  },
  consulting: {
    label: 'Consulting / Coaching',
    modules: ['contact', 'booking'],
    features: {
      contact: ['clients', 'deals', 'invoices', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Lead', 'Discovery Call', 'Proposal', 'Active', 'Closed Won', 'Closed Lost'],
  },
  trades: {
    label: 'Trades & Home Repair',
    modules: ['contact'],
    features: {
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Enquiry', 'Quote Sent', 'Job Scheduled', 'In Progress', 'Invoiced', 'Paid'],
  },
  cleaning: {
    label: 'Cleaning & Home Care',
    modules: ['contact', 'booking'],
    features: {
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Inquiry', 'Quoted', 'Booked', 'Completed', 'Recurring'],
  },
  real_estate: {
    label: 'Real Estate & Property',
    modules: ['contact', 'property'],
    features: {
      // 'companies' removed: no Company model, no route, no page.
      // 'jobs' added: a letting is a tracked unit with a tenant and a rent schedule.
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team'],
    },
    pipelineStages: ['Prospect', 'Showing', 'Offer', 'Under Contract', 'Closed'],
  },
  wellness: {
    label: 'Wellness, Fitness & Clinic',
    modules: ['contact', 'booking'],
    features: {
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Inquiry', 'Intake Booked', 'Active Plan', 'Completed', 'Repeat Member'],
  },
  general: {
    label: 'General Small Business',
    modules: ['contact'],
    features: {
      contact: ['clients', 'deals', 'invoices', 'activities', 'tasks', 'team', 'reliability'],
    },
    pipelineStages: ['Lead', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost'],
  },
};

export const useBusinessSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      settings: {
    vertical: null,
    enabledModules: ['contact'],
    enabledFeatures: {
      // 'jobs' added. An account that has not run the wizard has no vertical, so it
      // gets the default — and the default had no jobs, so /contact/jobs bounced
      // anyone who had not been through setup.
      // 'team' added: /contact/team and /contact/team/:id are FeatureGate'd on it
      // and no preset enabled it, so the staff roster was unreachable for every
      // account — including the people jobs get assigned to.
      contact: ['clients', 'deals', 'invoices', 'jobs', 'activities', 'tasks', 'team', 'reliability'],
    },
    customFields: {},
    pipelineStages: [],
    dashboardLayout: [],
    hideAdvancedByDefault: true,
    hasCompletedSetup: false,
  },
  setSettings: (settings) => set({ settings }),
  setVertical: (vertical) => set((state) => ({
    settings: {
      ...state.settings,
      vertical,
      activeBlueprintId: vertical,
      enabledBlueprintIds: [vertical],
      activePacks: [vertical],
    },
  })),
  applyBlueprintPack: (blueprintId, mode = 'replace', serverEnabled) => set((state) => {
    const current = state.settings.enabledBlueprintIds ?? [];
    const isGeneral = blueprintId === 'general' || blueprintId === 'general_crm';
    const nextEnabled =
      serverEnabled && serverEnabled.length > 0
        ? serverEnabled
        : isGeneral && mode === 'replace'
        ? []
        : mode === 'add' && !current.includes(blueprintId)
        ? [...current, blueprintId]
        : [blueprintId];
    const mappedVertical =
      blueprintId === 'property'
        ? 'real_estate'
        : blueprintId === 'freight'
        ? 'trades'
        : blueprintId === 'salon_beauty'
        ? 'salon'
        : isGeneral
        ? 'general'
        : blueprintId;
    const presetKey = mappedVertical === 'home_services' ? 'trades' : mappedVertical;
    const preset = VERTICAL_PRESETS[presetKey] ?? VERTICAL_PRESETS.general;
    const existingContact = state.settings.enabledFeatures?.contact ?? [];
    const mergedContact = Array.from(new Set([...existingContact, ...(preset?.features?.contact ?? ['jobs'])]));
    return {
      settings: {
        ...state.settings,
        vertical: mappedVertical,
        activeBlueprintId: blueprintId,
        enabledBlueprintIds: nextEnabled,
        activePacks: nextEnabled,
        hasCompletedSetup: true,
        enabledModules: preset ? Array.from(new Set([...state.settings.enabledModules, ...preset.modules])) : state.settings.enabledModules,
        enabledFeatures: {
          ...state.settings.enabledFeatures,
          ...(preset?.features ?? {}),
          contact: mergedContact,
        },
      },
    };
  }),
  activateWorkspace: (workspace) => set((state) => {
    const rawBp = workspace.activeBlueprintId ?? workspace.vertical ?? 'general_crm';
    const isGeneral = rawBp === 'general' || rawBp === 'general_crm';
    const mappedVertical =
      rawBp === 'salon_beauty'
        ? 'salon'
        : rawBp === 'property'
        ? 'real_estate'
        : rawBp === 'freight'
        ? 'trades'
        : isGeneral
        ? 'general'
        : workspace.vertical || rawBp;
    const nextEnabled = Array.isArray(workspace.enabledBlueprintIds) && workspace.enabledBlueprintIds.length > 0
      ? workspace.enabledBlueprintIds
      : isGeneral
      ? []
      : [rawBp];
    const presetKey = mappedVertical === 'home_services' ? 'trades' : mappedVertical;
    const preset = VERTICAL_PRESETS[presetKey] ?? VERTICAL_PRESETS.general;
    return {
      settings: {
        ...state.settings,
        businessId: workspace.id,
        ...(workspace.name ? { businessName: workspace.name } : {}),
        vertical: mappedVertical,
        activeBlueprintId: rawBp,
        enabledBlueprintIds: nextEnabled,
        activePacks: nextEnabled,
        hasCompletedSetup: true,
        enabledModules: preset ? Array.from(new Set(['contact', ...preset.modules])) : ['contact'],
        enabledFeatures: {
          ...state.settings.enabledFeatures,
          ...(preset?.features ?? {}),
          contact: Array.from(
            new Set([
              'clients',
              'deals',
              'invoices',
              'jobs',
              'activities',
              'tasks',
              'team',
              ...(preset?.features?.contact ?? []),
            ]),
          ),
        },
      },
    };
  }),
  hydrateFromServer: (remote) => set((state) => {
    const row = remote && typeof remote === 'object' && remote.data && typeof remote.data === 'object'
      ? remote.data
      : remote;
    if (!row || typeof row !== 'object' || Array.isArray(row)) return state;

    const remoteBusinessId =
      typeof row.businessId === 'string' && row.businessId.trim() ? row.businessId.trim() : null;
    const remoteEnabled = Array.isArray(row.enabledBlueprintIds)
      ? row.enabledBlueprintIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const remoteActive =
      typeof row.activeBlueprintId === 'string' && row.activeBlueprintId.trim()
        ? row.activeBlueprintId.trim()
        : null;
    const remoteVertical =
      typeof row.vertical === 'string' && row.vertical.trim() && row.vertical.trim() !== 'general'
        ? row.vertical.trim()
        : null;

    const hasServerPack = Boolean(remoteActive) || remoteEnabled.length > 0;
    const localHasPack =
      Boolean(state.settings.activeBlueprintId) ||
      Boolean(state.settings.enabledBlueprintIds && state.settings.enabledBlueprintIds.length > 0);
    const shouldAdoptVertical = !hasServerPack && !localHasPack && Boolean(remoteVertical);

    if (!remoteBusinessId && !hasServerPack && !shouldAdoptVertical) {
      return state;
    }

    if (hasServerPack || shouldAdoptVertical) {
      const primaryPack = (remoteActive ?? remoteEnabled[0] ?? remoteVertical)!;
      const nextEnabled = remoteEnabled.length > 0 ? remoteEnabled : [primaryPack];
      const mappedVertical =
        primaryPack === 'property'
          ? 'real_estate'
          : primaryPack === 'freight'
          ? 'trades'
          : primaryPack;
      const preset = VERTICAL_PRESETS[mappedVertical];
      const existingContact = state.settings.enabledFeatures?.contact ?? [];
      const mergedContact = Array.from(
        new Set([...existingContact, ...(preset?.features?.contact ?? ['jobs'])]),
      );

      return {
        settings: {
          ...state.settings,
          ...(remoteBusinessId ? { businessId: remoteBusinessId } : {}),
          vertical: mappedVertical,
          activeBlueprintId: primaryPack,
          enabledBlueprintIds: nextEnabled,
          activePacks: nextEnabled,
          hasCompletedSetup: true,
          enabledModules: preset
            ? Array.from(new Set([...state.settings.enabledModules, ...preset.modules]))
            : state.settings.enabledModules,
          enabledFeatures: {
            ...state.settings.enabledFeatures,
            ...(preset?.features ?? {}),
            contact: mergedContact,
          },
        },
      };
    }

    return {
      settings: {
        ...state.settings,
        ...(remoteBusinessId ? { businessId: remoteBusinessId } : {}),
      },
    };
  }),
  applyPreset: (vertical) => set((state) => {
    const preset = VERTICAL_PRESETS[vertical];
    if (!preset) return state;
    return {
      settings: {
        ...state.settings,
        vertical,
        activeBlueprintId: vertical,
        enabledBlueprintIds: [vertical],
        activePacks: [vertical],
        enabledModules: preset.modules,
        enabledFeatures: preset.features,
        pipelineStages: preset.pipelineStages.map((name, i) => ({ id: `stage-${i}`, name, order: i })),
        hasCompletedSetup: false,
      },
    };
  }),
  markSetupComplete: () => set((state) => ({
    settings: { ...state.settings, hasCompletedSetup: true },
  })),
  toggleModule: (moduleId) => set((state) => {
    const modules = [...state.settings.enabledModules];
    const index = modules.indexOf(moduleId);
    if (index > -1) {
      modules.splice(index, 1);
    } else {
      modules.push(moduleId);
    }
    return { settings: { ...state.settings, enabledModules: modules } };
  }),
  toggleFeature: (moduleId, featureId) => set((state) => {
    const features = { ...state.settings.enabledFeatures };
    if (!features[moduleId]) {
      features[moduleId] = [];
    }
    const modFeatures = [...features[moduleId]];
    const index = modFeatures.indexOf(featureId);
    if (index > -1) {
      modFeatures.splice(index, 1);
    } else {
      modFeatures.push(featureId);
    }
    features[moduleId] = modFeatures;
    return { settings: { ...state.settings, enabledFeatures: features } };
  }),
}), { name: 'business-settings-storage' }));
