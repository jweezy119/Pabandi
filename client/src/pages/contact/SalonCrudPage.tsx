import { useEffect, useState } from 'react';
import DashboardLayout from '../../components/DashboardLayout';
import { apiClient } from '../../services/api';

type Kind = 'services' | 'stylists' | 'guests';

type SalonRecord = { id: string; data: any };

const TABS: { kind: Kind; label: string; noun: string; empty: string }[] = [
  { kind: 'services', label: 'Service menu', noun: 'service', empty: 'No services yet. Add the first service the salon offers.' },
  { kind: 'stylists', label: 'Stylists & chairs', noun: 'stylist or chair', empty: 'No stylists or chairs yet. Add someone who works the salon.' },
  { kind: 'guests', label: 'Guests', noun: 'guest', empty: 'No guests yet. Add a guest who wants to book.' },
];

const FIELDS: Record<Kind, { key: string; label: string; type?: string; options?: string[]; required?: boolean; full?: boolean }[]> = {
  services: [
    { key: 'service_name', label: 'Service name', required: true, full: true },
    { key: 'category', label: 'Category', options: ['Bridal', 'Party Makeup', 'Hair', 'Color', 'Skin', 'Nails', 'Waxing'] },
    { key: 'price_pkr', label: 'Price (PKR)', type: 'number' },
    { key: 'duration_min', label: 'Duration (minutes)', type: 'number' },
    { key: 'buffer_min', label: 'Buffer (minutes)', type: 'number' },
    { key: 'deposit_rule', label: 'Deposit rule (PKR or %)', full: true },
    { key: 'active', label: 'Active', type: 'checkbox' },
  ],
  stylists: [
    { key: 'name', label: 'Name', required: true, full: true },
    { key: 'role', label: 'Role', options: ['Stylist', 'Chair', 'Coordinator', 'Owner'] },
    { key: 'skills', label: 'Skills', full: true },
    { key: 'work_days', label: 'Work days', full: true },
    { key: 'hours', label: 'Hours', full: true },
    { key: 'chair_room_type', label: 'Chair / room type', full: true },
    { key: 'active', label: 'Active', type: 'checkbox' },
  ],
  guests: [
    { key: 'name', label: 'Name', required: true, full: true },
    { key: 'whatsapp_phone', label: 'WhatsApp phone', type: 'tel', full: true },
    { key: 'preferred_stylist', label: 'Preferred stylist', full: true },
    { key: 'notes', label: 'Notes', type: 'textarea', full: true },
  ],
};

export default function SalonCrudPage() {
  const [kind, setKind] = useState<Kind>('services');
  const [records, setRecords] = useState<SalonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SalonRecord | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const current = TABS.find((tab) => tab.kind === kind)!;
  const fields = FIELDS[kind];

  async function load() {
    setLoading(true);
    setError('');
    try {
      const response = await apiClient.get(`/salon/crud/${encodeURIComponent(kind)}`);
      setRecords(response.data?.data?.records ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Could not load this list.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  function openCreate() {
    setEditing(null);
    setForm({});
    setModalOpen(true);
  }

  function openEdit(record: SalonRecord) {
    setEditing(record);
    setForm({ ...record.data });
    setModalOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, any> = {};
      for (const field of fields) {
        const value = form[field.key];
        if (field.type === 'checkbox') {
          payload[field.key] = Boolean(value);
        } else if (value === '' || value === undefined) {
          payload[field.key] = null;
        } else if (field.type === 'number') {
          const number = Number(value);
          payload[field.key] = Number.isFinite(number) ? number : value;
        } else {
          payload[field.key] = value;
        }
      }
      if (editing) {
        await apiClient.put(`/salon/crud/${encodeURIComponent(kind)}/${encodeURIComponent(editing.id)}`, payload);
      } else {
        await apiClient.post(`/salon/crud/${encodeURIComponent(kind)}`, payload);
      }
      setModalOpen(false);
      setEditing(null);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Could not save this entry.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardLayout
      osName="Contact OS"
      osIcon="C"
      osColor="clay"
      navItems={[
        { path: '/contact/salon', label: 'Salon board', icon: 'calendar_today' },
        { path: '/contact/settings/salon-setup', label: 'Salon setup', icon: 'settings' },
      ]}
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Salon setup</h1>
            <p className="mt-1 text-sm text-slate-500">Add or edit services, stylists/chairs, and guests. This is the minimal pre-pilot list.</p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-black hover:bg-emerald-400"
          >
            Add {current.noun}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {TABS.map((tab) => (
            <button
              key={tab.kind}
              type="button"
              onClick={() => setKind(tab.kind)}
              className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold ${kind === tab.kind ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div> : null}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}
            </div>
          ) : records.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{current.empty}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {records.map((record) => {
                const data = record.data ?? {};
                const title = data.service_name ?? data.name ?? 'Untitled';
                const subtitle = kind === 'services'
                  ? `${data.category ?? 'Service'} · ${data.duration_min ?? '—'} min · PKR ${data.price_pkr ?? '—'}`
                  : kind === 'stylists'
                    ? `${data.role ?? 'Stylist'} · ${data.skills ?? 'Skills not set'}`
                    : `${data.whatsapp_phone ?? 'No phone'} · ${data.preferred_stylist ?? 'No stylist preference'}`;
                return (
                  <div key={record.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{title}</p>
                        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
                        {data.notes ? <p className="mt-2 line-clamp-3 text-xs text-slate-500">{data.notes}</p> : null}
                        {data.active === false ? <span className="mt-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Inactive</span> : null}
                      </div>
                      <button type="button" onClick={() => openEdit(record)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                        Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editing ? `Edit ${current.noun}` : `Add ${current.noun}`}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-500 hover:text-slate-900" aria-label="Close">×</button>
            </div>

            <form onSubmit={save} className="space-y-3">
              {fields.map((field: (typeof fields)[number]) => {
                const id = `${kind}-${field.key}`;
                const common = {
                  id,
                  value: form[field.key] ?? '',
                  onChange: (event: any) => setForm((prev: any) => ({ ...prev, [field.key]: event.target.value })),
                  className: 'min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm',
                };
                if (field.type === 'checkbox') {
                  return (
                    <label key={field.key} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <input id={id} type="checkbox" checked={Boolean(form[field.key])} onChange={(e) => setForm((prev: any) => ({ ...prev, [field.key]: e.target.checked }))} className="h-4 w-4" />
                      {field.label}
                    </label>
                  );
                }
                if (field.type === 'textarea') {
                  return (
                    <div key={field.key}>
                      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-600">{field.label}</label>
                      <textarea {...common} rows={3} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                    </div>
                  );
                }
                if (field.options) {
                  return (
                    <div key={field.key}>
                      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-600">{field.label}</label>
                      <select {...common} className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                        <option value="">Select…</option>
                        {field.options.map((option: string) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </div>
                  );
                }
                return (
                  <div key={field.key}>
                    <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-600">{field.label}{field.required ? ' *' : ''}</label>
                    <input {...common} type={field.type === 'tel' ? 'tel' : field.type === 'number' ? 'number' : 'text'} inputMode={field.type === 'tel' ? 'tel' : undefined} />
                  </div>
                );
              })}
              {error ? <div className="rounded-xl bg-rose-50 p-2 text-xs text-rose-700">{error}</div> : null}
              <div className="flex gap-2 pt-2">
                <button type="submit" disabled={saving} className="min-h-[44px] flex-1 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-black disabled:opacity-50">
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Add entry'}
                </button>
                <button type="button" onClick={() => setModalOpen(false)} className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600">Cancel</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </DashboardLayout>
  );
}