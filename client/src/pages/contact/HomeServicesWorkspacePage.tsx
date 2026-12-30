import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CrmRecordFormModal, type RecordField } from '../../components/CrmRecordFormModal';
import { Button } from '../../components/primitives/Button';
import { Card } from '../../components/primitives/Card';
import { buildAuthenticatedHeaders, getClientApiHost } from '../../config/workspaceTypes';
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

const INSPECTION_COLORS: Record<string, string> = {
  Green: 'bg-emerald-500/15 text-emerald-800 border-emerald-500/30',
  Yellow: 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  Red: 'bg-rose-500/15 text-rose-800 border-rose-500/30',
};

export default function HomeServicesWorkspacePage() {
  const location = useLocation();
  const activeTab = new URLSearchParams(location.search).get('tab') || 'overview';
  const [jobObject, setJobObject] = useState<HomeObjectDef | null>(null);
  const [records, setRecords] = useState<HomeRecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<HomeRecordRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const host = getClientApiHost();
      const objRes = await fetch(`${host}/api/v1/crm/builder/objects`, {
        headers: buildAuthenticatedHeaders(),
      });
      let found: HomeObjectDef | null = null;
      if (objRes.ok) {
        const list: HomeObjectDef[] = (await objRes.json()).data || [];
        found =
          list.find((o) =>
            `${o.name}|${o.pluralName ?? ''}`.toLowerCase().includes('home service'),
          ) || null;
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

  const summary = useMemo(() => {
    let scheduled = 0;
    let redInspections = 0;
    let depositsProtected = 0;
    for (const r of records) {
      const status = readFieldValue(r.data, fieldByName('status', 'Status'));
      const insp = readFieldValue(r.data, fieldByName('inspection_status', 'Inspection status'));
      const dep = Number(readFieldValue(r.data, fieldByName('deposit_amount', 'Deposit amount'), '')) || 0;
      if (status && status !== '—' && status !== 'Complete') scheduled += 1;
      if (insp === 'Red') redInspections += 1;
      if (dep > 0) depositsProtected += 1;
    }
    return { total: records.length, scheduled, redInspections, depositsProtected };
  }, [records, fieldByName]);

  const handleSave = async (data: Record<string, unknown>) => {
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
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--soft-stone)]">
            🏠 Home Services &amp; Trades Workspace
          </p>
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">
            {activeTab === 'inspections' ? 'Property Inspections & Field Photos' : 'Field Dispatch, Properties & Estimates'}
          </h1>
          <p className="text-sm text-[var(--soft-stone)]">
            Manage properties, crew arrival windows, Green/Yellow/Red inspections, milestones, and protected deposits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/contact/deals"
            className="min-h-[42px] inline-flex items-center rounded-xl border border-[var(--warm-sand)] bg-white px-3.5 text-sm font-semibold text-[var(--warm-ink)]"
          >
            Estimates
          </Link>
          <Link
            to="/contact/invoices"
            className="min-h-[42px] inline-flex items-center rounded-xl border border-[var(--warm-sand)] bg-white px-3.5 text-sm font-semibold text-[var(--warm-ink)]"
          >
            Protected Deposits &amp; Invoices
          </Link>
          <Button
            variant="primary"
            onClick={() => {
              setEditingRow(null);
              setModalOpen(true);
            }}
            disabled={!jobObject}
          >
            + New Home Service Job
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card padding="md">
          <p className="text-xs text-[var(--soft-stone)]">Properties &amp; Jobs</p>
          <p className="text-2xl font-bold text-[var(--warm-ink)] mt-1">{summary.total}</p>
        </Card>
        <Card padding="md">
          <p className="text-xs text-[var(--soft-stone)]">Active Crew Dispatches</p>
          <p className="text-2xl font-bold text-[var(--warm-ink)] mt-1">{summary.scheduled}</p>
        </Card>
        <Card padding="md">
          <p className="text-xs text-[var(--soft-stone)]">Red Inspection Alerts</p>
          <p className="text-2xl font-bold text-[var(--warm-ink)] mt-1">{summary.redInspections}</p>
        </Card>
        <Card padding="md">
          <p className="text-xs text-[var(--soft-stone)]">Protected Deposits</p>
          <p className="text-2xl font-bold text-[var(--warm-ink)] mt-1">{summary.depositsProtected}</p>
        </Card>
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[var(--warm-ink)]">
            {activeTab === 'inspections' ? 'Inspection Checklist (Green / Yellow / Red)' : 'Active Property Jobs & Crew Schedule'}
          </h2>
          <span className="text-xs text-[var(--soft-stone)]">{records.length} records</span>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--soft-stone)]">Loading workspace…</p>
        ) : records.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="font-semibold text-[var(--warm-ink)]">No home service jobs logged yet</p>
            <p className="text-xs text-[var(--soft-stone)]">
              Add a property address, system type (HVAC, Plumbing, Roofing), arrival window, and deposit terms.
            </p>
            <Button
              variant="primary"
              onClick={() => {
                setEditingRow(null);
                setModalOpen(true);
              }}
            >
              + New Entry
            </Button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {records.map((row) => {
              const address = readFieldValue(row.data, fieldByName('property_address', 'Property address'));
              const customer = readFieldValue(row.data, fieldByName('customer_client', 'Customer / client'));
              const system = readFieldValue(row.data, fieldByName('system_type', 'System type'));
              const crew = readFieldValue(row.data, fieldByName('job_crew', 'Job crew'));
              const windowText = readFieldValue(row.data, fieldByName('arrival_window', 'Arrival window'));
              const insp = readFieldValue(row.data, fieldByName('inspection_status', 'Inspection status'));
              const status = readFieldValue(row.data, fieldByName('status', 'Status'));
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    setEditingRow(row);
                    setModalOpen(true);
                  }}
                  className="w-full rounded-xl border border-[var(--warm-sand)] bg-white p-3.5 text-left hover:border-[var(--clay)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[var(--warm-ink)] truncate">
                      {address !== '—' ? address : customer !== '—' ? customer : 'Property Job'}
                    </p>
                    <p className="text-xs text-[var(--soft-stone)] mt-0.5">
                      System: {system} · Crew: {crew} · Arrival: {windowText}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {insp !== '—' && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          INSPECTION_COLORS[insp] || 'bg-gray-100 text-gray-700 border-gray-200'
                        }`}
                      >
                        {insp} Inspection
                      </span>
                    )}
                    <span className="rounded-full bg-[var(--cream)] px-2.5 py-0.5 text-xs font-semibold text-[var(--warm-ink)]">
                      {status}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {modalOpen && jobObject && (
        <CrmRecordFormModal
          objectName={jobObject.name}
          fields={jobObject.fields}
          initialData={editingRow?.data}
          mode={editingRow ? 'edit' : 'create'}
          saving={saving}
          onClose={() => {
            setModalOpen(false);
            setEditingRow(null);
          }}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
