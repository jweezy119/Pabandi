import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { CrmRecordFormModal, type RecordField } from '../../components/CrmRecordFormModal';
import { Button, EmptyState, Sheet } from '../../components/primitives';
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
import {
  formatWorkspaceMoney,
  resolveWorkspaceRegion,
  VERTICAL_WORKSPACES,
} from '../../config/verticalWorkspaces';
import { buildAuthenticatedHeaders, getClientApiHost } from '../../config/workspaceTypes';
import { useTheme } from '../../hooks/useTheme';
import { apiClient } from '../../services/api';
import { readFieldValue } from '../../utils/crmRecordData';

interface HomeObjectDef {
  id: string;
  name: string;
  pluralName?: string | null;
  fields: RecordField[];
}

interface HomeRecordRow {
  id: string;
  data: Record<string, unknown>;
}

const INSPECTION_BADGES: Record<string, { label: string; color: string; bg: string; border: string }> = {
  Green: { label: 'Green Inspection', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0' },
  Yellow: { label: 'Yellow Inspection', color: '#92400e', bg: '#fffbeb', border: '#fde68a' },
  Red: { label: 'Red Alert', color: '#9f1239', bg: '#fff1f2', border: '#fecdd3' },
};

const readStorage = (key: string, fallback: string) => {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function HomeServicesWorkspacePage() {
  const cfg = VERTICAL_WORKSPACES.home_services;
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  const initialTab = new URLSearchParams(location.search).get('tab');
  const [view, setView] = useState<string>(initialTab === 'inspections' ? 'inspections' : 'dashboard');
  const [simpleMode, setSimpleMode] = useState(() => readStorage('pbn-homeservices-simple', 'true') !== 'false');
  const [dockMode, setDockMode] = useState<'pill' | 'sidebar'>(() =>
    readStorage('pbn-homeservices-dock', 'pill') === 'sidebar' ? 'sidebar' : 'pill',
  );
  const advanced = !simpleMode;

  const [jobObject, setJobObject] = useState<HomeObjectDef | null>(null);
  const [records, setRecords] = useState<HomeRecordRow[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [profileForm, setProfileForm] = useState<Record<string, any>>({ country: 'US', currency: 'USD' });
  const [squareStatus, setSquareStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const [stageFilter, setStageFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<HomeRecordRow | null>(null);
  const [selectedRow, setSelectedRow] = useState<HomeRecordRow | null>(null);

  const region = useMemo(() => resolveWorkspaceRegion(profileForm, 'US'), [profileForm]);
  const { currency } = region;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const host = getClientApiHost();
      const [objRes, metricsRes] = await Promise.all([
        fetch(`${host}/api/v1/crm/builder/objects`, { headers: buildAuthenticatedHeaders() }),
        apiClient.get('/workspace/home_services/metrics').catch(() => null),
      ]);

      if (metricsRes?.data?.data) {
        const m = metricsRes.data.data;
        setMetrics(m);
        setProfileForm(m.profile || { country: m.country || 'US', currency: m.currency || 'USD' });
        setSquareStatus(m.squareStatus || null);
      }

      let found: HomeObjectDef | null = null;
      if (objRes.ok) {
        const list: HomeObjectDef[] = (await objRes.json()).data || [];
        found =
          list.find((o) => `${o.name}|${o.pluralName ?? ''}`.toLowerCase().includes('home service')) || null;
      }
      if (!found) {
        const useRes = await fetch(`${host}/api/v1/crm/builder/templates/builtin:home-services/use`, {
          method: 'POST',
          headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        });
        if (useRes.ok) {
          found = (await useRes.json()).data || null;
        }
      }
      setJobObject(found);
      if (found?.id) {
        const recRes = await fetch(`${host}/api/v1/crm/builder/objects/${found.id}/records`, {
          headers: buildAuthenticatedHeaders(),
        });
        if (recRes.ok) {
          setRecords((await recRes.json()).data || []);
        }
      }
    } catch {
      /* offline fallback */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const fieldByName = useCallback(
    (name: string, fallbackLabel: string): RecordField =>
      jobObject?.fields.find(
        (f) => f.name === name || f.label.toLowerCase() === fallbackLabel.toLowerCase(),
      ) ?? { id: name, name, label: fallbackLabel, type: 'text' },
    [jobObject],
  );

  const localKpis = useMemo(() => {
    let activeProjects = 0;
    let pendingEstimates = 0;
    let protectedDepositsTotal = 0;
    let depositsCount = 0;
    let milestonesDue = 0;
    let redInspections = 0;
    let crewAssigned = 0;

    for (const r of records) {
      const status = readFieldValue(r.data, fieldByName('status', 'Status'), 'Lead');
      const insp = readFieldValue(r.data, fieldByName('inspection_status', 'Inspection status'), '');
      const dep = Number(readFieldValue(r.data, fieldByName('deposit_amount', 'Deposit amount'), '')) || 0;
      const crew = readFieldValue(r.data, fieldByName('job_crew', 'Job crew'), '');
      const paid = Boolean(r.data?.deposit_paid) || String(r.data?.deposit_status || '').toUpperCase() === 'CONFIRMED';

      if (!['Completed', 'Complete', 'Cancelled'].includes(status)) activeProjects += 1;
      if (['Lead', 'Estimate'].includes(status)) pendingEstimates += 1;
      if (insp === 'Red') redInspections += 1;
      if (crew && crew !== '—') crewAssigned += 1;
      if (dep > 0 && paid) {
        protectedDepositsTotal += dep;
        depositsCount += 1;
      }
      if (['Deposit', 'Scheduled', 'In Progress', 'Walkthrough'].includes(status)) milestonesDue += 1;
    }

    const crewUtilization = records.length > 0 ? Math.round((crewAssigned / records.length) * 100) : 0;
    return {
      values: {
        activeProjects: metrics?.kpis?.activeProjects ?? activeProjects,
        pendingEstimates: metrics?.kpis?.pendingEstimates ?? pendingEstimates,
        protectedDepositsTotal: metrics?.kpis?.protectedDepositsTotal ?? protectedDepositsTotal,
        milestonesDue: metrics?.kpis?.milestonesDue ?? milestonesDue,
        crewUtilization: metrics?.kpis?.crewUtilization ?? crewUtilization,
      },
      notes: {
        totalPropertiesNote: `${records.length} total properties`,
        redInspectionsNote: redInspections > 0 ? `${redInspections} Red inspection alerts` : 'No Red inspection alerts',
        depositsCountNote: `${depositsCount} deposits protected`,
        scheduledCrewNote: `${crewAssigned} crew dispatches assigned`,
      },
    };
  }, [records, fieldByName, metrics]);

  const boardItems: WorkspaceBoardItem[] = useMemo(
    () =>
      records.map((row) => {
        const address = readFieldValue(row.data, fieldByName('property_address', 'Property address'));
        const customer = readFieldValue(row.data, fieldByName('customer_client', 'Customer / client'));
        const system = readFieldValue(row.data, fieldByName('system_type', 'System type'));
        const crew = readFieldValue(row.data, fieldByName('job_crew', 'Job crew'));
        const windowText = readFieldValue(row.data, fieldByName('arrival_window', 'Arrival window'));
        const insp = readFieldValue(row.data, fieldByName('inspection_status', 'Inspection status'), '');
        const rawStatus = readFieldValue(row.data, fieldByName('status', 'Status'), 'Lead');
        const dep = Number(readFieldValue(row.data, fieldByName('deposit_amount', 'Deposit amount'), '')) || 0;
        const stage = cfg.board.stages.some((s) => s.key === rawStatus) ? rawStatus : 'Lead';

        return {
          id: row.id,
          stage,
          title: address !== '—' ? address : customer !== '—' ? customer : 'Property Project',
          subtitle: `${system !== '—' ? system : 'Home Service'} · ${customer !== '—' ? customer : 'Homeowner'}`,
          meta: `Crew: ${crew} · Arrival: ${windowText}`,
          amountLabel: dep > 0 ? formatWorkspaceMoney(dep, currency) : undefined,
          badge: INSPECTION_BADGES[insp],
          raw: row,
        };
      }),
    [records, fieldByName, cfg.board.stages, currency],
  );

  const pendingItems: WorkspacePendingItem[] = useMemo(() => {
    if (Array.isArray(metrics?.pendingDeposits) && metrics.pendingDeposits.length > 0) {
      return metrics.pendingDeposits;
    }
    return records
      .filter((r) => {
        const dep = Number(readFieldValue(r.data, fieldByName('deposit_amount', 'Deposit amount'), '')) || 0;
        const paid = Boolean(r.data?.deposit_paid) || String(r.data?.deposit_status || '').toUpperCase() === 'CONFIRMED';
        return dep > 0 && !paid;
      })
      .map((r) => ({
        id: r.id,
        title: readFieldValue(r.data, fieldByName('property_address', 'Property address'), 'Property Project'),
        subtitle: readFieldValue(r.data, fieldByName('system_type', 'System type'), 'Home Service'),
        clientName: readFieldValue(r.data, fieldByName('customer_client', 'Customer / client'), 'Homeowner'),
        amount: Number(readFieldValue(r.data, fieldByName('deposit_amount', 'Deposit amount'), '')) || 0,
        currency,
        status: String(r.data?.deposit_status || 'DEPOSIT_PENDING'),
        paymentRail: region.isUS ? 'Square' : 'Raast',
        magicLinkPath: `/b/${r.id}`,
      }));
  }, [metrics, records, fieldByName, currency, region.isUS]);

  function toggleSimpleMode() {
    setSimpleMode((curr) => {
      const next = !curr;
      try { window.localStorage.setItem('pbn-homeservices-simple', next ? 'true' : 'false'); } catch { /* ignore */ }
      return next;
    });
  }

  function toggleDockMode() {
    setDockMode((curr) => {
      const next = curr === 'pill' ? 'sidebar' : 'pill';
      try { window.localStorage.setItem('pbn-homeservices-dock', next); } catch { /* ignore */ }
      return next;
    });
  }

  async function handleSaveRecord(data: Record<string, unknown>) {
    if (!jobObject) return;
    setSaving(true);
    try {
      const host = getClientApiHost();
      const url = editingRow
        ? `${host}/api/v1/crm/builder/objects/${jobObject.id}/records/${editingRow.id}`
        : `${host}/api/v1/crm/builder/objects/${jobObject.id}/records`;
      const res = await fetch(url, {
        method: editingRow ? 'PATCH' : 'POST',
        headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ data }),
      });
      if (res.ok) {
        setModalOpen(false);
        setEditingRow(null);
        setMessage(editingRow ? 'Project updated.' : 'Home service project created.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveStage(row: HomeRecordRow, nextStage: string) {
    if (!jobObject) return;
    const statusField = fieldByName('status', 'Status');
    const nextData = {
      ...row.data,
      [statusField.name]: nextStage,
      status: nextStage,
    };
    const host = getClientApiHost();
    const res = await fetch(`${host}/api/v1/crm/builder/objects/${jobObject.id}/records/${row.id}`, {
      method: 'PATCH',
      headers: buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ data: nextData }),
    });
    if (res.ok) {
      setSelectedRow(null);
      setMessage(`Project moved to ${nextStage}.`);
      await load();
    }
  }

  async function handleConfirmDeposit(item: WorkspacePendingItem) {
    try {
      await apiClient.post(`/workspace/home_services/deposits/${item.id}/confirm`, {});
      setMessage(`Protected deposit confirmed for ${item.title}.`);
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not confirm deposit.');
    }
  }

  async function handleRejectDeposit(item: WorkspacePendingItem) {
    try {
      await apiClient.post(`/workspace/home_services/deposits/${item.id}/reject`, {});
      setMessage(`Marked deposit as needs retry for ${item.title}.`);
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not update deposit status.');
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.put('/workspace/home_services/profile', { profile: profileForm });
      if (res.data?.data?.profile) setProfileForm(res.data.data.profile);
      if (res.data?.data?.squareStatus) setSquareStatus(res.data.data.squareStatus);
      setMessage('Home Services settings saved.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  function copyMagicLink(recordId: string) {
    const url = `${window.location.origin}/b/${recordId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setMessage(`Magic Link copied: ${url}`);
  }

  function renderView() {
    if (loading) {
      return (
        <div className="salon-skeleton-list">
          {[0, 1, 2].map((i) => <div key={i} className="salon-skeleton" />)}
        </div>
      );
    }

    if (view === 'deposits') {
      return (
        <WorkspacePendingQueue
          heading="Pending Deposits & Milestones"
          items={pendingItems}
          currency={currency}
          onConfirm={handleConfirmDeposit}
          onReject={handleRejectDeposit}
          onCopyMagicLink={(item) => copyMagicLink(item.id)}
          onOpenItem={(item) => {
            const match = records.find((r) => r.id === item.id);
            if (match) setSelectedRow(match);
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
          hasTestTarget={records.length > 0}
          onTestSquareCheckout={() => {
            if (records[0]) window.open(`/b/${records[0].id}`, '_blank', 'noopener,noreferrer');
            else { setEditingRow(null); setModalOpen(true); }
          }}
        />
      );
    }

    if (view === 'board') {
      return (
        <div className="space-y-4">
          <div className="salon-dashboard__head">
            <div>
              <p className="salon-eyebrow">{cfg.label}</p>
              <h1 className="salon-display">Project &amp; Milestone Board</h1>
              <p className="salon-subhead">Track every property from Lead and Estimate through Protected Deposit, Crew Dispatch, Walkthrough, and Completion.</p>
            </div>
            <Button onClick={() => { setEditingRow(null); setModalOpen(true); }} disabled={!jobObject}>
              {cfg.primaryCtaLabel}
            </Button>
          </div>
          <WorkspaceStageBoard
            stages={cfg.board.stages}
            items={boardItems}
            activeStageFilter={stageFilter}
            searchQuery={searchQuery}
            onStageFilterChange={setStageFilter}
            onSearchChange={setSearchQuery}
            onSelectItem={(item) => setSelectedRow(item.raw)}
            onMoveStage={(item, nextStage) => void handleMoveStage(item.raw, nextStage)}
          />
        </div>
      );
    }

    if (view === 'inspections' || view === 'properties') {
      const inspRecords = view === 'inspections'
        ? records.filter((r) => readFieldValue(r.data, fieldByName('inspection_status', 'Inspection status'), '') !== '')
        : records;
      return (
        <div className="space-y-4">
          <div className="salon-dashboard__head">
            <div>
              <p className="salon-eyebrow">{cfg.label}</p>
              <h1 className="salon-display">
                {view === 'inspections' ? 'Property Inspections (G / Y / R)' : 'Properties & Access Notes'}
              </h1>
              <p className="salon-subhead">
                {view === 'inspections'
                  ? 'Review Green, Yellow, and Red field inspections before releasing milestones.'
                  : 'Every homeowner property, access instructions, assigned crew, and arrival window.'}
              </p>
            </div>
            <Button onClick={() => { setEditingRow(null); setModalOpen(true); }} disabled={!jobObject}>
              {cfg.primaryCtaLabel}
            </Button>
          </div>

          {inspRecords.length === 0 ? (
            <EmptyState
              icon="home_repair_service"
              title="No properties logged yet"
              description="Add a property address, trade type, arrival window, and protected deposit terms."
              actionText={cfg.primaryCtaLabel}
              onAction={() => { setEditingRow(null); setModalOpen(true); }}
            />
          ) : (
            <div className="grid gap-3">
              {inspRecords.map((row) => {
                const address = readFieldValue(row.data, fieldByName('property_address', 'Property address'));
                const customer = readFieldValue(row.data, fieldByName('customer_client', 'Customer / client'));
                const system = readFieldValue(row.data, fieldByName('system_type', 'System type'));
                const crew = readFieldValue(row.data, fieldByName('job_crew', 'Job crew'));
                const windowText = readFieldValue(row.data, fieldByName('arrival_window', 'Arrival window'));
                const insp = readFieldValue(row.data, fieldByName('inspection_status', 'Inspection status'), '');
                const status = readFieldValue(row.data, fieldByName('status', 'Status'), 'Lead');
                const badge = INSPECTION_BADGES[insp];
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSelectedRow(row)}
                    className="salon-card p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:shadow-md transition-shadow"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--salon-ink)] truncate">
                        {address !== '—' ? address : customer}
                      </p>
                      <p className="text-xs text-[var(--salon-muted)] mt-0.5">
                        {system} · Crew: {crew} · Arrival: {windowText}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {badge ? (
                        <span className="salon-category-pill" style={{ background: badge.bg, color: badge.color, borderColor: badge.border }}>
                          {badge.label}
                        </span>
                      ) : null}
                      <span className="salon-pill salon-pill--neutral">{status}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // Dashboard (default)
    return (
      <div className="salon-dashboard">
        <div className="salon-dashboard__head">
          <div>
            <p className="salon-eyebrow">{cfg.label}</p>
            <h1 className="salon-display">Field &amp; Property Desk</h1>
            <p className="salon-subhead">{cfg.subtitle}</p>
          </div>
          <div className="salon-dashboard__actions">
            <Button variant="secondary" onClick={() => setView('board')}>View project board</Button>
            {pendingItems.length > 0 ? (
              <Button variant="secondary" onClick={() => setView('deposits')}>
                Review deposits ({pendingItems.length})
              </Button>
            ) : null}
            <Button onClick={() => { setEditingRow(null); setModalOpen(true); }} disabled={!jobObject}>
              {cfg.primaryCtaLabel}
            </Button>
          </div>
        </div>

        <WorkspaceKpiGrid
          defs={cfg.kpis}
          values={localKpis.values}
          notes={localKpis.notes}
          currency={currency}
          advanced={advanced}
        />

        <div className="salon-grid salon-grid--2">
          <section className="salon-card p-5 space-y-3">
            <div className="salon-card-heading">
              <h2>Active Property Dispatches</h2>
              <button type="button" className="text-xs font-semibold text-[var(--salon-teal)] underline" onClick={() => setView('board')}>
                Open board
              </button>
            </div>
            {records.length === 0 ? (
              <EmptyState
                icon="home_repair_service"
                title="No home service projects yet"
                description="Log a property address, trade system (HVAC, Plumbing, Roofing), arrival window, and protected deposit."
                actionText={cfg.primaryCtaLabel}
                onAction={() => { setEditingRow(null); setModalOpen(true); }}
              />
            ) : (
              <div className="space-y-2">
                {records.slice(0, 6).map((row) => {
                  const address = readFieldValue(row.data, fieldByName('property_address', 'Property address'));
                  const system = readFieldValue(row.data, fieldByName('system_type', 'System type'));
                  const windowText = readFieldValue(row.data, fieldByName('arrival_window', 'Arrival window'));
                  const insp = readFieldValue(row.data, fieldByName('inspection_status', 'Inspection status'), '');
                  const status = readFieldValue(row.data, fieldByName('status', 'Status'), 'Lead');
                  const badge = INSPECTION_BADGES[insp];
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelectedRow(row)}
                      className="w-full rounded-xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-3 text-left flex items-center justify-between gap-2 hover:shadow-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[var(--salon-ink)] truncate">{address}</p>
                        <p className="text-xs text-[var(--salon-muted)]">{system} · Arrival: {windowText}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {badge ? (
                          <span className="salon-category-pill text-[11px]" style={{ background: badge.bg, color: badge.color, borderColor: badge.border }}>
                            {badge.label}
                          </span>
                        ) : null}
                        <span className="salon-pill salon-pill--neutral">{status}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="salon-card p-5 space-y-3">
            <div className="salon-card-heading">
              <h2>Pending Deposits &amp; Milestones</h2>
              <button type="button" className="text-xs font-semibold text-[var(--salon-teal)] underline" onClick={() => setView('deposits')}>
                Review queue
              </button>
            </div>
            {pendingItems.length === 0 ? (
              <p className="text-sm text-[var(--salon-muted)] py-6 text-center">
                All protected deposits and milestones are up to date.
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
                      <p className="text-xs text-[var(--salon-muted)]">{item.clientName} · {formatWorkspaceMoney(item.amount, currency)}</p>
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
      onPrimaryCta={() => { setEditingRow(null); setModalOpen(true); }}
      extraHeaderTools={
        advanced ? (
          <Button variant="ghost" onClick={() => setView('trust')}>Trust Passport</Button>
        ) : null
      }
      overlays={
        <>
          <CrmRecordFormModal
            open={modalOpen && Boolean(jobObject)}
            objectName={jobObject?.name || 'Home Service Job'}
            fields={jobObject?.fields || []}
            initialData={editingRow?.data}
            saving={saving}
            onClose={() => {
              setModalOpen(false);
              setEditingRow(null);
            }}
            onSubmit={handleSaveRecord}
          />

          <Sheet
            isOpen={Boolean(selectedRow)}
            onClose={() => setSelectedRow(null)}
            title={
              selectedRow
                ? readFieldValue(selectedRow.data, fieldByName('property_address', 'Property address'), 'Property Project')
                : 'Project Details'
            }
            description="Manage estimate link, protected deposit, crew stage, and homeowner walkthrough."
          >
            {selectedRow ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Client</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('customer_client', 'Customer / client'))}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Trade / System</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('system_type', 'System type'))}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Crew</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('job_crew', 'Job crew'))}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Arrival Window</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('arrival_window', 'Arrival window'))}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Inspection</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('inspection_status', 'Inspection status'))}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--salon-muted)]">Status</span>
                    <span className="font-semibold">{readFieldValue(selectedRow.data, fieldByName('status', 'Status'), 'Lead')}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => copyMagicLink(selectedRow.id)}>Copy Estimate &amp; Magic Link</Button>
                  <Button
                    variant="secondary"
                    onClick={() => window.open(`/b/${selectedRow.id}`, '_blank', 'noopener,noreferrer')}
                  >
                    Open Magic Link
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const target = selectedRow;
                      setSelectedRow(null);
                      setEditingRow(target);
                      setModalOpen(true);
                    }}
                  >
                    Edit fields
                  </Button>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--salon-line)]">
                  <p className="salon-eyebrow">Advance Stage</p>
                  <div className="flex flex-wrap gap-2">
                    {cfg.board.stages.map((st) => (
                      <Button
                        key={st.key}
                        variant="secondary"
                        onClick={() => void handleMoveStage(selectedRow, st.key)}
                      >
                        {st.label}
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
  );
}
