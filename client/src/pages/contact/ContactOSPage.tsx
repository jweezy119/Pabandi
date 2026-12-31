import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import { CheckCircle2 } from 'lucide-react';
import {
  WorkspaceKpiGrid,
  WorkspacePendingQueue,
  WorkspaceRegionSettings,
  WorkspaceShell,
  WorkspaceStageBoard,
  type WorkspaceBoardItem,
  type WorkspacePendingItem,
} from '../../components/workspace';
import SalonTrustPassportPanel from '../../components/salon/SalonTrustPassportPanel';
import { Button, ClayBadge, EmptyState, Input, Sheet } from '../../components/primitives';
import {
  formatWorkspaceMoney,
  resolveWorkspaceRegion,
  VERTICAL_WORKSPACES,
} from '../../config/verticalWorkspaces';
import { useBusinessSettings } from '../../hooks/useBusinessSettings';
import { useTheme } from '../../hooks/useTheme';
import { useVerticalPersona } from '../../config/verticalPersonas';
import { useAuthStore } from '../../store/authStore';
import { statsService, type BusinessStats } from '../../services/statsService';
import { apiClient } from '../../services/api';

const readStorage = (key: string, fallback: string) => {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function ContactOSPage() {
  const cfg = VERTICAL_WORKSPACES.general_crm;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const persona = useVerticalPersona();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  const [view, setView] = useState<string>('dashboard');
  const [simpleMode, setSimpleMode] = useState(() => readStorage('pbn-crm-simple', 'true') !== 'false');
  const [dockMode, setDockMode] = useState<'pill' | 'sidebar'>(() =>
    readStorage('pbn-crm-dock', 'pill') === 'sidebar' ? 'sidebar' : 'pill',
  );
  const advanced = !simpleMode;

  const [businessName, setBusinessName] = useState<string>('Your Business');
  const [loading, setLoading] = useState(true);
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  // Unified workspace metrics + deals + tasks
  const [metrics, setMetrics] = useState<any>(null);
  const [deals, setDeals] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [profileForm, setProfileForm] = useState<Record<string, any>>({ country: 'US', currency: 'USD' });
  const [squareStatus, setSquareStatus] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  // Deal board filters & modals
  const [stageFilter, setStageFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newDealOpen, setNewDealOpen] = useState(false);
  const [dealForm, setDealForm] = useState({ title: '', value: '', stage: 'LEAD', ownerName: '', notes: '' });
  const [selectedDeal, setSelectedDeal] = useState<any>(null);

  const region = useMemo(() => resolveWorkspaceRegion(profileForm, 'US'), [profileForm]);
  const { currency } = region;

  const enrollNow = async (fallbackName: string): Promise<boolean> => {
    try {
      const currentUser = useAuthStore.getState().user;
      const name =
        (currentUser as { business?: { name?: string } | null } | null)?.business?.name
        || (currentUser as { businessName?: string | null } | null)?.businessName
        || fallbackName;
      await useAuthStore.getState().enrollBusiness({
        businessName: String(name),
        ownerName:
          (currentUser as { name?: string | null } | null)?.name
          || (currentUser as { firstName?: string | null } | null)?.firstName
          || String(name),
        serviceType: (useBusinessSettings.getState?.() as { vertical?: string } | null)?.vertical || 'general',
      });
      return true;
    } catch {
      return false;
    }
  };

  const { data: stats, isLoading: statsLoading, error: statsError } = useQuery<BusinessStats>(
    'businessDashboardStats',
    statsService.business,
    { refetchInterval: 30_000, refetchIntervalInBackground: false, retry: 1 },
  );

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [metricsRes, dealsRes, tasksRes] = await Promise.all([
        apiClient.get('/workspace/general_crm/metrics').catch(() => null),
        apiClient.get('/crm/deals').catch(() => null),
        apiClient.get('/crm/tasks').catch(() => null),
      ]);
      if (metricsRes?.data?.data) {
        const m = metricsRes.data.data;
        setMetrics(m);
        setProfileForm(m.profile || { country: m.country || 'US', currency: m.currency || 'USD' });
        setSquareStatus(m.squareStatus || null);
      }
      if (Array.isArray(dealsRes?.data?.data)) setDeals(dealsRes.data.data);
      if (Array.isArray(tasksRes?.data?.data)) setTasks(tasksRes.data.data);
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    if (statsLoading) return;
    const status = (statsError as any)?.response?.status ?? (statsError as any)?.status;
    if (statsError && (status === 401 || status === 403)) {
      setEnrolled(false);
      setLoading(false);
      return;
    }
    if (stats?.businessName) {
      setBusinessName(stats.businessName);
      setEnrolled(true);
      setLoading(false);
      void loadWorkspaceData();
      return;
    }
    if (stats && !stats.businessId) {
      if (statsError) {
        setLoading(false);
        return;
      }
      const local = useBusinessSettings.getState().settings;
      const looksSetUp = local.hasCompletedSetup || Boolean(local.vertical);
      if (looksSetUp) {
        void enrollNow('Your workspace').then((ok) => {
          setEnrolled(ok);
          setLoading(false);
          if (ok) void loadWorkspaceData();
        });
      } else {
        setEnrolled(false);
        setLoading(false);
      }
      return;
    }
    setLoading(false);
    void loadWorkspaceData();
  }, [stats, statsLoading, statsError, loadWorkspaceData]);

  useEffect(() => {
    if (enrolled === false) {
      navigate('/contact/setup', { replace: true });
    }
  }, [enrolled, navigate]);

  const todaysRealJobs = stats?.todayJobs ?? [];

  const checkIn = async (bookingId: string) => {
    setCheckingInId(bookingId);
    try {
      await apiClient.post(`/bookings/public/${bookingId}/attend`, {});
      setMessage('Attendance recorded.');
    } finally {
      setCheckingInId(null);
      await queryClient.invalidateQueries('businessDashboardStats');
    }
  };

  function toggleSimpleMode() {
    setSimpleMode((curr) => {
      const next = !curr;
      try { window.localStorage.setItem('pbn-crm-simple', next ? 'true' : 'false'); } catch { /* ignore */ }
      return next;
    });
  }

  function toggleDockMode() {
    setDockMode((curr) => {
      const next = curr === 'pill' ? 'sidebar' : 'pill';
      try { window.localStorage.setItem('pbn-crm-dock', next); } catch { /* ignore */ }
      return next;
    });
  }

  async function handleCreateDeal(event: FormEvent) {
    event.preventDefault();
    if (!dealForm.title.trim()) return;
    setSaving(true);
    try {
      await apiClient.post('/crm/deals', {
        title: dealForm.title.trim(),
        value: Number(dealForm.value) || 0,
        stage: dealForm.stage,
        ownerName: dealForm.ownerName.trim() || undefined,
        notes: dealForm.notes.trim() || undefined,
        currency,
      });
      setNewDealOpen(false);
      setDealForm({ title: '', value: '', stage: 'LEAD', ownerName: '', notes: '' });
      setMessage('Deal created.');
      await loadWorkspaceData();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not create deal.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveDealStage(deal: any, nextStage: string) {
    try {
      await apiClient.patch(`/crm/deals/${deal.id}`, { stage: nextStage });
      setSelectedDeal(null);
      setMessage(`Deal moved to ${nextStage}.`);
      await loadWorkspaceData();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not update deal stage.');
    }
  }

  async function handleCompleteTask(taskId: string) {
    try {
      await apiClient.patch(`/crm/tasks/${taskId}`, { status: 'COMPLETED' });
      setMessage('Task marked completed.');
      await loadWorkspaceData();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not update task.');
    }
  }

  async function handleConfirmDeposit(item: WorkspacePendingItem) {
    try {
      await apiClient.post(`/workspace/general_crm/deposits/${item.id}/confirm`, {});
      setMessage(`Payment confirmed for ${item.title}.`);
      await loadWorkspaceData();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not confirm payment.');
    }
  }

  async function handleRejectDeposit(item: WorkspacePendingItem) {
    try {
      await apiClient.post(`/workspace/general_crm/deposits/${item.id}/reject`, {});
      setMessage(`Marked ${item.title} as needs follow-up.`);
      await loadWorkspaceData();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not update status.');
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.put('/workspace/general_crm/profile', { profile: profileForm });
      if (res.data?.data?.profile) setProfileForm(res.data.data.profile);
      if (res.data?.data?.squareStatus) setSquareStatus(res.data.data.squareStatus);
      setMessage('Business settings saved.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  const dealBoardItems: WorkspaceBoardItem[] = useMemo(
    () =>
      deals.map((d) => ({
        id: d.id,
        stage: cfg.board.stages.some((s) => s.key === String(d.stage || '').toUpperCase())
          ? String(d.stage).toUpperCase()
          : 'LEAD',
        title: d.title || 'Untitled Deal',
        subtitle: d.ownerName ? `Owner: ${d.ownerName}` : 'Unassigned',
        meta: d.notes || undefined,
        amountLabel: formatWorkspaceMoney(Number(d.value || 0), currency),
        raw: d,
      })),
    [deals, cfg.board.stages, currency],
  );

  const pendingItems: WorkspacePendingItem[] = useMemo(
    () => (Array.isArray(metrics?.pendingDeposits) ? metrics.pendingDeposits : []),
    [metrics],
  );

  const kpiValues = useMemo(() => {
    const openDeals = deals.filter((d) => !['WON', 'LOST'].includes(String(d.stage || '').toUpperCase()));
    const openValue = openDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
    return {
      openDealsValue: metrics?.kpis?.openDealsValue ?? openValue,
      weightedPipeline: metrics?.kpis?.weightedPipeline ?? Math.round(openValue * 0.4),
      tasksOverdue: metrics?.kpis?.tasksOverdue ?? 0,
      unpaidInvoicesTotal: metrics?.kpis?.unpaidInvoicesTotal ?? 0,
      activeClients: metrics?.kpis?.activeClients ?? 0,
    };
  }, [metrics, deals]);

  const kpiNotes = useMemo(
    () =>
      metrics?.notes ?? {
        openDealsCountNote: `${deals.length} deals`,
        wonDealsNote: `${deals.filter((d) => String(d.stage || '').toUpperCase() === 'WON').length} won`,
        openTasksNote: `${tasks.filter((t) => String(t.status || '').toUpperCase() !== 'COMPLETED').length} open tasks`,
        unpaidInvoicesCountNote: `${pendingItems.length} unpaid`,
      },
    [metrics, deals, tasks, pendingItems.length],
  );

  void user;

  function renderView() {
    if (loading) {
      return (
        <div className="salon-skeleton-list">
          {[0, 1, 2].map((i) => <div key={i} className="salon-skeleton" />)}
        </div>
      );
    }

    if (view === 'pipeline') {
      return (
        <div className="space-y-4">
          <div className="salon-dashboard__head">
            <div>
              <p className="salon-eyebrow">{cfg.label}</p>
              <h1 className="salon-display">Deal Pipeline</h1>
              <p className="salon-subhead">Move opportunities from Lead and Proposal through Protected Deposit and Won.</p>
            </div>
            <Button onClick={() => setNewDealOpen(true)}>{cfg.primaryCtaLabel}</Button>
          </div>
          <WorkspaceStageBoard
            stages={cfg.board.stages}
            items={dealBoardItems}
            activeStageFilter={stageFilter}
            searchQuery={searchQuery}
            onStageFilterChange={setStageFilter}
            onSearchChange={setSearchQuery}
            onSelectItem={(item) => setSelectedDeal(item.raw)}
            onMoveStage={(item, nextStage) => void handleMoveDealStage(item.raw, nextStage)}
          />
        </div>
      );
    }

    if (view === 'tasks') {
      return (
        <div className="space-y-4">
          <div className="salon-dashboard__head">
            <div>
              <p className="salon-eyebrow">{cfg.label}</p>
              <h1 className="salon-display">Tasks &amp; Follow-Ups</h1>
              <p className="salon-subhead">Stay ahead of overdue next steps and client deliverables.</p>
            </div>
            <Button variant="secondary" onClick={() => navigate('/contact/tasks')}>Open full tasks</Button>
          </div>
          {tasks.length === 0 ? (
            <EmptyState
              icon="check_circle"
              title="No open tasks"
              description="All caught up! Create a task or log a deal next step."
              actionText="Open Tasks"
              onAction={() => navigate('/contact/tasks')}
            />
          ) : (
            <div className="grid gap-3">
              {tasks.map((t) => (
                <section key={t.id} className="salon-card p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[var(--salon-ink)] truncate">{t.title}</p>
                    <p className="text-xs text-[var(--salon-muted)]">
                      {t.priority || 'MEDIUM'} · {t.dueDate ? `Due ${String(t.dueDate).slice(0, 10)}` : 'No due date'}
                    </p>
                  </div>
                  {String(t.status || '').toUpperCase() === 'COMPLETED' ? (
                    <span className="salon-pill salon-pill--neutral">Completed</span>
                  ) : (
                    <Button variant="secondary" onClick={() => void handleCompleteTask(t.id)}>Complete</Button>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (view === 'deposits') {
      return (
        <WorkspacePendingQueue
          heading="Pending Deposits & Unpaid Invoices"
          items={pendingItems}
          currency={currency}
          onConfirm={handleConfirmDeposit}
          onReject={handleRejectDeposit}
          onCopyMagicLink={(item) => {
            const url = `${window.location.origin}${item.magicLinkPath || `/invoice/${item.id}`}`;
            navigator.clipboard?.writeText(url).catch(() => {});
            setMessage(`Payment link copied: ${url}`);
          }}
        />
      );
    }

    if (view === 'trust') {
      return <SalonTrustPassportPanel onMessage={setMessage} />;
    }

    if (view === 'settings') {
      return (
        <WorkspaceRegionSettings
          verticalLabel={cfg.label}
          cashModeLabel={cfg.labels.cashModeLabel}
          fallbackCountry="US"
          profileForm={profileForm}
          squareStatus={squareStatus}
          saving={saving}
          simpleMode={simpleMode}
          dockMode={dockMode}
          isLight={isLight}
          onChangeProfile={(patch) => setProfileForm((curr) => ({ ...curr, ...patch }))}
          onSave={handleSaveSettings}
          onToggleSimple={toggleSimpleMode}
          onToggleDockMode={toggleDockMode}
          onToggleTheme={toggleTheme}
          onOpenTrustPassport={() => setView('trust')}
          hasTestTarget={pendingItems.length > 0}
          onTestSquareCheckout={() => {
            if (pendingItems[0]?.magicLinkPath) {
              window.open(pendingItems[0].magicLinkPath, '_blank', 'noopener,noreferrer');
            } else {
              navigate('/contact/invoices?new=1');
            }
          }}
        />
      );
    }

    // Command Center Dashboard (default)
    return (
      <div className="salon-dashboard">
        <div className="salon-dashboard__head">
          <div>
            <p className="salon-eyebrow">{persona.label}</p>
            <h1 className="salon-display">{businessName}</h1>
            <p className="salon-subhead">{persona.dashboardGreeting}</p>
          </div>
          <div className="salon-dashboard__actions">
            <Button variant="secondary" onClick={() => setView('pipeline')}>Deal pipeline</Button>
            <Button variant="secondary" onClick={() => navigate('/contact/invoices?new=1')}>New invoice</Button>
            <Button onClick={() => setNewDealOpen(true)}>{cfg.primaryCtaLabel}</Button>
          </div>
        </div>

        <WorkspaceKpiGrid
          defs={cfg.kpis}
          values={kpiValues}
          notes={kpiNotes}
          currency={currency}
          advanced={advanced}
        />

        <div className="salon-grid salon-grid--2">
          <section className="salon-card p-5 space-y-3">
            <div className="salon-card-heading">
              <h2>Today&apos;s Jobs &amp; Schedule</h2>
              <Link to="/contact/bookings" className="text-xs font-semibold text-[var(--salon-teal)] underline">
                View all →
              </Link>
            </div>
            {todaysRealJobs.length === 0 ? (
              <p className="text-sm text-[var(--salon-muted)] py-6 text-center">
                No bookings scheduled today — a clear day to advance your open deals.
              </p>
            ) : (
              <div className="space-y-2">
                {todaysRealJobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[var(--salon-ink)] truncate">{job.client}</p>
                      <p className="text-xs text-[var(--salon-muted)]">
                        {job.service} · {new Date(job.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <ClayBadge
                        label={job.status === 'attended' ? 'Attended' : job.status === 'confirmed' ? 'Confirmed' : 'Pending'}
                        variant={job.status === 'attended' ? 'success' : job.status === 'confirmed' ? 'info' : 'neutral'}
                        size="sm"
                      />
                      {job.status !== 'attended' ? (
                        <Button
                          variant="secondary"
                          disabled={checkingInId === job.id}
                          onClick={() => void checkIn(job.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1 inline" />
                          {checkingInId === job.id ? 'Checking in…' : 'Check-in'}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="salon-card p-5 space-y-3">
            <div className="salon-card-heading">
              <h2>Pending Deposits &amp; Invoices</h2>
              <button type="button" className="text-xs font-semibold text-[var(--salon-teal)] underline" onClick={() => setView('deposits')}>
                Review queue
              </button>
            </div>
            {pendingItems.length === 0 ? (
              <p className="text-sm text-[var(--salon-muted)] py-6 text-center">
                No unpaid invoices or pending deposits right now.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingItems.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[var(--salon-ink)] truncate">{item.title}</p>
                      <p className="text-xs text-[var(--salon-muted)]">
                        {item.clientName} · {formatWorkspaceMoney(item.amount, currency)}
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => void handleConfirmDeposit(item)}>Confirm</Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{businessName} — Command Center</title>
      </Helmet>
      <WorkspaceShell
        config={cfg}
        dockMode={dockMode}
        advanced={advanced}
        isLight={isLight}
        activeView={view}
        message={message}
        onDismissMessage={() => setMessage('')}
        onNavigate={(nextView) => setView(nextView)}
        onToggleSimple={toggleSimpleMode}
        onToggleDockMode={toggleDockMode}
        onToggleTheme={toggleTheme}
        onPrimaryCta={() => setNewDealOpen(true)}
        extraHeaderTools={
          advanced ? (
            <Button variant="ghost" onClick={() => setView('trust')}>Trust Passport</Button>
          ) : null
        }
        overlays={
          <>
            <Sheet
              isOpen={newDealOpen}
              onClose={() => setNewDealOpen(false)}
              title="New deal"
              description="Add a client opportunity to your deal pipeline."
              footer={
                <>
                  <Button variant="secondary" onClick={() => setNewDealOpen(false)}>Cancel</Button>
                  <Button type="submit" form="crm-new-deal-form" disabled={saving}>
                    {saving ? 'Saving…' : 'Create deal'}
                  </Button>
                </>
              }
            >
              <form id="crm-new-deal-form" onSubmit={(e) => void handleCreateDeal(e)} className="space-y-3">
                <Input
                  label="Deal title *"
                  value={dealForm.title}
                  onChange={(e) => setDealForm((c) => ({ ...c, title: e.target.value }))}
                  placeholder="Website redesign retainer"
                  required
                />
                <Input
                  label={`Deal value (${currency})`}
                  type="number"
                  value={dealForm.value}
                  onChange={(e) => setDealForm((c) => ({ ...c, value: e.target.value }))}
                  placeholder="2500"
                />
                <label className="block text-sm font-medium">
                  Stage
                  <select
                    className="salon-select mt-1 w-full"
                    value={dealForm.stage}
                    onChange={(e) => setDealForm((c) => ({ ...c, stage: e.target.value }))}
                  >
                    {cfg.board.stages.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <Input
                  label="Owner / contact"
                  value={dealForm.ownerName}
                  onChange={(e) => setDealForm((c) => ({ ...c, ownerName: e.target.value }))}
                  placeholder="Client or account owner"
                />
                <Input
                  label="Notes"
                  value={dealForm.notes}
                  onChange={(e) => setDealForm((c) => ({ ...c, notes: e.target.value }))}
                  placeholder="Next step, proposal scope, or target close date"
                />
              </form>
            </Sheet>

            <Sheet
              isOpen={Boolean(selectedDeal)}
              onClose={() => setSelectedDeal(null)}
              title={selectedDeal?.title || 'Deal Details'}
              description="Advance pipeline stage or create an invoice."
            >
              {selectedDeal ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-4 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[var(--salon-muted)]">Value</span>
                      <span className="font-mono font-bold">{formatWorkspaceMoney(Number(selectedDeal.value || 0), currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--salon-muted)]">Stage</span>
                      <span className="font-semibold">{selectedDeal.stage}</span>
                    </div>
                    {selectedDeal.notes ? (
                      <p className="text-xs text-[var(--salon-muted)] pt-2 border-t border-[var(--salon-line)]">
                        {selectedDeal.notes}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => navigate('/contact/invoices?new=1')}>Create Invoice &amp; Deposit Link</Button>
                    <Button variant="secondary" onClick={() => navigate('/contact/deals')}>Open in Deals</Button>
                  </div>
                  <div className="space-y-2 pt-2 border-t border-[var(--salon-line)]">
                    <p className="salon-eyebrow">Move Stage</p>
                    <div className="flex flex-wrap gap-2">
                      {cfg.board.stages.map((s) => (
                        <Button
                          key={s.key}
                          variant="secondary"
                          onClick={() => void handleMoveDealStage(selectedDeal, s.key)}
                        >
                          {s.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </Sheet>
          </>
        }
      >
        {renderView()}
      </WorkspaceShell>
    </>
  );
}
