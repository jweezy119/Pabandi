import DashboardLayout from '../../../components/DashboardLayout';
import { useNavigate } from 'react-router-dom';
import { Card } from '../../../components/primitives/Card';
import { useAuthStore } from '../../../store/authStore';
import { useBusinessSettings } from '../../../hooks/useBusinessSettings';
import { PackSwitcherCard } from '../../contact/PackSettingsPage';



export function SettingsHubPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const store = useBusinessSettings();
  const settings = store?.settings;
  const canManageBilling = user?.role === 'BUSINESS_OWNER' || user?.role === 'OWNER' || (user as any)?.isOwner === true;

  const enabledPacks = (settings?.enabledBlueprintIds ?? []).map((p) => p.toLowerCase());
  const activePack = (settings?.activeBlueprintId ?? settings?.vertical ?? '').toLowerCase();
  const hasExplicitNonSalonPack =
    (enabledPacks.length > 0 && !enabledPacks.some((p) => p.includes('salon') || p.includes('beauty'))) ||
    (enabledPacks.length === 0 && Boolean(activePack) && activePack !== 'general' && !activePack.includes('salon') && !activePack.includes('beauty'));

  const settingsCards = [
    { id: 'profile', icon: 'storefront', title: 'Business Profile', desc: 'Name, logo, address, timezone', path: '/contact/settings/profile' },
    { id: 'salon-setup', icon: 'content_cut', title: 'Salon & Beauty Setup', desc: 'Merchant account, top 5 services, deposit rules', path: '/contact/settings/salon-setup' },
    { id: 'salon-billing', icon: 'receipt_long', title: 'Pabandi Billing', desc: 'Top-up packs, receipts, prepaid balance (separate from guest deposits)', path: '/contact/settings/salon-billing' },
    { id: 'subscription', icon: 'paid', title: 'Subscription & Billing', desc: 'Tier, saas credit, invoices', path: '/contact/settings/subscription' },
    { id: 'modules', icon: 'extension', title: 'Modules', desc: 'Toggle features and CRM modules', path: '/contact/settings/modules' },
    { id: 'packs', icon: 'widgets', title: 'Templates & Packs', desc: 'Switch or combine Salon, Auto Repair, Property & Freight packs', path: '/contact/settings/packs' },
    { id: 'custom-fields', icon: 'text_fields', title: 'Custom Fields', desc: 'Define fields for CRM records', path: '/contact/settings/custom-fields' },
    { id: 'pipeline', icon: 'view_kanban', title: 'Pipeline Settings', desc: 'Manage deal stages and probabilities', path: '/contact/settings/pipeline' },
    { id: 'services', icon: 'design_services', title: 'Service Catalog', desc: 'Manage your offered services', path: '/contact/settings/services' },
    { id: 'payment', icon: 'payments', title: 'Payment & Escrow', desc: 'Deposit rules and invoicing preferences', path: '/contact/settings/payment' },
    { id: 'trust', icon: 'verified_user', title: 'Trust Settings', desc: 'Thresholds, escrow triggers, scores', path: '/contact/settings/trust' },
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
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay" >
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="clay-heading pb-2">
          <h1 className="text-2xl font-bold" style={{ color: 'var(--warm-ink)' }}>Settings Hub</h1>
          <p className="text-sm text-[var(--soft-stone)] mt-0.5">Manage your workspace configuration</p>
        </div>

        <PackSwitcherCard />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {settingsCards.map(card => {
            const locked = card.id === 'salon-billing' && !canManageBilling;
            return (
              <Card
                key={card.id}
                padding="lg"
                className="cursor-pointer hover:shadow-md transition-shadow group flex items-start gap-4"
                onClick={locked ? undefined : () => navigate(card.path)}
              >
                <div className="w-10 h-10 rounded-full bg-[var(--clay)]/10 flex items-center justify-center text-[var(--clay)] group-hover:bg-[var(--clay)] group-hover:text-[var(--warm-ink)] transition-colors">
                  <span className="material-symbols-outlined text-[20px]">{locked ? 'lock' : card.icon}</span>
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-[var(--warm-ink)]">{card.title}</h3>
                  <p className="text-xs text-[var(--soft-stone)] mt-1 leading-relaxed">
                    {locked ? 'Managed by the business owner. Ask the owner to update billing or confirm receipts.' : card.desc}
                  </p>
                </div>
                {!locked ? (
                  <span className="material-symbols-outlined text-[var(--soft-stone)] opacity-0 group-hover:opacity-100 transition-opacity">chevron_right</span>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
}
