import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateBusinessModal, type OrphanObjectSummary } from '../../../components/CreateBusinessModal';
import type { WorkspaceSummary } from '../../../components/BusinessSwitcher';
import DashboardLayout from '../../../components/DashboardLayout';
import { Button } from '../../../components/primitives/Button';
import { Card } from '../../../components/primitives/Card';
import {
  buildAuthenticatedHeaders,
  getClientApiHost,
  resolveClientWorkspaceType,
  workspacePathForBusiness,
} from '../../../config/workspaceTypes';
import { useBusinessSettings } from '../../../hooks/useBusinessSettings';
import { invalidateCustomObjectsCache } from '../../../hooks/useCustomObjects';
import { resetBusinessSettingsSyncCache } from '../../../hooks/useSyncBusinessSettings';
import { useAuthStore } from '../../../store/authStore';
import { PackSwitcherCard } from '../../contact/PackSettingsPage';

export function SettingsHubPage() {
  const navigate = useNavigate();
  const { user, token } = useAuthStore();
  const store = useBusinessSettings();
  const settings = store?.settings;
  const canManageBilling =
    user?.role === 'BUSINESS_OWNER' || user?.role === 'OWNER' || (user as any)?.isOwner === true;

  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [orphanObjects, setOrphanObjects] = useState<OrphanObjectSummary[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const loadWorkspaces = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${getClientApiHost()}/api/v1/businesses`, {
        headers: buildAuthenticatedHeaders(),
      });
      if (res.ok) {
        const body = await res.json();
        setWorkspaces(Array.isArray(body?.data) ? body.data : []);
        setOrphanObjects(Array.isArray(body?.orphanObjects) ? body.orphanObjects : []);
      }
    } catch {
      /* offline fallback */
    }
  }, [token]);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const switchAndOpen = async (biz: WorkspaceSummary) => {
    try {
      const res = await fetch(`${getClientApiHost()}/api/v1/businesses/${encodeURIComponent(biz.id)}/active`, {
        method: 'PATCH',
        headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const body = res.ok ? await res.json().catch(() => ({})) : {};
      const nextBiz = body?.data?.id ? { ...biz, ...body.data } : biz;
      resetBusinessSettingsSyncCache();
      invalidateCustomObjectsCache();
      store?.activateWorkspace?.(nextBiz);
      navigate(workspacePathForBusiness(nextBiz));
    } catch {
      /* ignore transient error */
    }
  };

  const claimOrphansInto = async (bizId: string) => {
    setClaiming(true);
    try {
      const res = await fetch(`${getClientApiHost()}/api/v1/businesses/${encodeURIComponent(bizId)}/claim-orphans`, {
        method: 'POST',
        headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
      });
      if (res.ok) {
        invalidateCustomObjectsCache();
        await loadWorkspaces();
      }
    } finally {
      setClaiming(false);
    }
  };

  const enabledPacks = (settings?.enabledBlueprintIds ?? []).map((p) => p.toLowerCase());
  const activePack = (settings?.activeBlueprintId ?? settings?.vertical ?? '').toLowerCase();
  const hasExplicitNonSalonPack =
    (enabledPacks.length > 0 && !enabledPacks.some((p) => p.includes('salon') || p.includes('beauty'))) ||
    (enabledPacks.length === 0 &&
      Boolean(activePack) &&
      activePack !== 'general' &&
      activePack !== 'general_crm' &&
      !activePack.includes('salon') &&
      !activePack.includes('beauty'));

  const settingsCards = [
    { id: 'profile', icon: 'storefront', title: 'Business Profile', desc: 'Name, logo, address, timezone', path: '/contact/settings/profile' },
    { id: 'salon-setup', icon: 'content_cut', title: 'Salon & Beauty Setup', desc: 'Merchant account, top 5 services, deposit rules', path: '/contact/settings/salon-setup' },
    { id: 'salon-billing', icon: 'receipt_long', title: 'Pabandi Billing', desc: 'Top-up packs, receipts, prepaid balance (separate from guest deposits)', path: '/contact/settings/salon-billing' },
    { id: 'subscription', icon: 'paid', title: 'Subscription & Billing', desc: 'Tier, saas credit, invoices', path: '/contact/settings/subscription' },
    { id: 'modules', icon: 'extension', title: 'Modules', desc: 'Toggle features and CRM modules', path: '/contact/settings/modules' },
    { id: 'packs', icon: 'widgets', title: 'Templates & Packs', desc: 'Switch or combine Salon, Auto Repair, Home Services & Full CRM packs', path: '/contact/settings/packs' },
    { id: 'custom-fields', icon: 'text_fields', title: 'Custom Fields', desc: 'Define fields for CRM records', path: '/contact/settings/custom-fields' },
    { id: 'pipeline', icon: 'view_kanban', title: 'Pipeline Settings', desc: 'Manage deal stages and probabilities', path: '/contact/settings/pipeline' },
    { id: 'services', icon: 'design_services', title: 'Service Catalog', desc: 'Manage your offered services', path: '/contact/settings/services' },
    { id: 'payment', icon: 'payments', title: 'Payment & Protected Deposits', desc: 'Deposit rules and invoicing preferences', path: '/contact/settings/payment' },
    { id: 'trust', icon: 'verified_user', title: 'Trust Settings', desc: 'Thresholds, deposit triggers, scores', path: '/contact/settings/trust' },
    { id: 'notifications', icon: 'notifications_active', title: 'Notifications', desc: 'Email, SMS, and in-app alerts', path: '/contact/settings/notifications' },
    { id: 'automations', icon: 'bolt', title: 'Automations', desc: 'Trigger rules and workflow actions', path: '/contact/settings/automations' },
    { id: 'channels', icon: 'mail', title: 'Email & Calendar', desc: 'Connected inbox and calendar sync', path: '/contact/settings/channels' },
    { id: 'tags', icon: 'sell', title: 'Tags & Lists', desc: 'Client segments, tags, and taxonomy', path: '/contact/settings/tags' },
    { id: 'api-keys', icon: 'key', title: 'API Keys', desc: 'Generate and manage API keys', path: '/contact/settings/api-keys' },
    { id: 'webhooks', icon: 'webhook', title: 'Webhooks', desc: 'Event subscriptions and delivery logs', path: '/contact/settings/webhooks' },
  ].filter((card) => {
    if (hasExplicitNonSalonPack && (card.id === 'salon-setup' || card.id === 'salon-billing')) {
      return false;
    }
    return true;
  });

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="clay-heading pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--warm-ink)' }}>
              Settings &amp; Workspaces
            </h1>
            <p className="text-sm text-[var(--soft-stone)] mt-0.5">
              Manage your businesses, vertical packs, and workspace preferences
            </p>
          </div>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            + New Business / Project
          </Button>
        </div>

        <Card padding="lg" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--warm-ink)' }}>
                Your Businesses
              </h2>
              <p className="text-xs text-[var(--soft-stone)]">
                Each business runs in its own isolated vertical workspace without cross-vertical menu clutter.
              </p>
            </div>
          </div>

          {workspaces.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--warm-sand)] p-5 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--warm-ink)]">No businesses created yet</p>
              <p className="text-xs text-[var(--soft-stone)]">
                Create a Salon &amp; Beauty, Auto Repair, Home Services, or General CRM workspace to get started.
              </p>
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                Create first business
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {workspaces.map((biz) => {
                const spec = resolveClientWorkspaceType(
                  biz.vertical,
                  biz.activeBlueprintId,
                  biz.enabledBlueprintIds,
                );
                const isActive = biz.isActive || biz.id === settings?.businessId;
                return (
                  <div
                    key={biz.id}
                    className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                      isActive
                        ? 'border-[var(--clay)] bg-[var(--cream)]'
                        : 'border-[var(--warm-sand)] bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--warm-ink)] truncate">
                        {spec.emoji} {biz.name}
                      </p>
                      <p className="text-xs text-[var(--soft-stone)]">
                        {spec.label} {isActive ? '· Active workspace' : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={isActive ? 'secondary' : 'primary'}
                      onClick={() => void switchAndOpen(biz)}
                    >
                      {isActive ? 'Open workspace' : 'Switch & open'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {orphanObjects.length > 0 && workspaces.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--warm-ink)]">
              <span>
                <strong>{orphanObjects.length} unassigned custom object(s)</strong> (
                {orphanObjects.map((o) => o.pluralName || o.name).join(', ')}) are not yet assigned to a business.
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={claiming}
                onClick={() =>
                  void claimOrphansInto(
                    workspaces.find((w) => w.isActive)?.id || workspaces[0].id,
                  )
                }
              >
                {claiming ? 'Assigning…' : 'Assign to active business'}
              </Button>
            </div>
          )}
        </Card>

        <PackSwitcherCard />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {settingsCards.map((card) => {
            const locked = card.id === 'salon-billing' && !canManageBilling;
            return (
              <Card
                key={card.id}
                padding="lg"
                className="cursor-pointer hover:shadow-md transition-shadow group flex items-start gap-4"
                onClick={locked ? undefined : () => navigate(card.path)}
              >
                <div className="w-10 h-10 rounded-full bg-[var(--clay)]/10 flex items-center justify-center text-[var(--clay)] group-hover:bg-[var(--clay)] group-hover:text-[var(--warm-ink)] transition-colors">
                  <span className="material-symbols-outlined text-[20px]">
                    {locked ? 'lock' : card.icon}
                  </span>
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-[var(--warm-ink)]">{card.title}</h3>
                  <p className="text-xs text-[var(--soft-stone)] mt-1 leading-relaxed">
                    {locked
                      ? 'Managed by the business owner. Ask the owner to update billing or confirm receipts.'
                      : card.desc}
                  </p>
                </div>
                {!locked ? (
                  <span className="material-symbols-outlined text-[var(--soft-stone)] opacity-0 group-hover:opacity-100 transition-opacity">
                    chevron_right
                  </span>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>

      <CreateBusinessModal
        isOpen={createOpen}
        orphanObjects={orphanObjects}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setCreateOpen(false);
          void loadWorkspaces();
          navigate(created.workspacePath);
        }}
      />
    </DashboardLayout>
  );
}
