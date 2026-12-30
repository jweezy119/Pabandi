import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Input, Sheet } from '../primitives';
import { formatSalonMoney, type SalonCurrency } from '../../utils/salonCurrency';

const CATEGORIES = ['Bridal', 'Party Makeup', 'Hair', 'Color', 'Skin', 'Nails', 'Waxing'];

const CATEGORY_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  Bridal: { bg: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' },
  'Party Makeup': { bg: '#FFF0DC', color: '#8A4514', border: '#F3D2A8' },
  Hair: { bg: '#E6F2FF', color: '#0B4F6C', border: '#B9D9EE' },
  Color: { bg: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' },
  Skin: { bg: '#DDF7F1', color: '#0B5D57', border: '#A9E4D9' },
  Nails: { bg: '#F3E8FF', color: '#5B21B6', border: '#DDD6FE' },
  Waxing: { bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' },
};

export default function SalonServicesPage({
  chairs,
  currency = 'PKR',
  onMessage,
  onServicesChanged,
}: {
  chairs: any[];
  currency?: SalonCurrency;
  onMessage: (msg: string) => void;
  onServicesChanged?: () => void;
}) {
  const isUS = currency === 'USD';
  const formatPrice = (n: number) => formatSalonMoney(n, currency);
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});

  async function load() {
    setLoading(true);
    try {
      const res = await apiClient.get('/salon/crud/services');
      setServices(res.data?.data?.records ?? []);
    } catch {
      try {
        const res = await apiClient.get('/salon/services');
        setServices(res.data?.data?.services ?? []);
      } catch (err: any) {
        onMessage(err?.response?.data?.error ?? 'Could not load service menu.');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      const d = s.data ?? {};
      const matchQ = !q || String(d.service_name ?? '').toLowerCase().includes(q) || String(d.category ?? '').toLowerCase().includes(q);
      const matchC = categoryFilter === 'All' || String(d.category ?? 'Hair') === categoryFilter;
      return matchQ && matchC;
    });
  }, [services, query, categoryFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      service_name: '',
      category: 'Hair',
      price_pkr: 2500,
      duration_min: 60,
      buffer_min: 10,
      deposit_rule: '20%',
      required_chair_room: '',
      add_ons: '',
      active: true,
    });
    setModalOpen(true);
  }

  function openEdit(record: any) {
    setEditing(record);
    setForm({ ...(record.data ?? {}) });
    setModalOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!String(form.service_name ?? '').trim()) {
      onMessage('Service name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        service_name: String(form.service_name ?? '').trim(),
        category: String(form.category ?? 'Hair'),
        price_pkr: Number(form.price_pkr ?? 0),
        duration_min: Math.max(15, Number(form.duration_min ?? 60)),
        buffer_min: Math.max(0, Number(form.buffer_min ?? 0)),
        deposit_rule: String(form.deposit_rule ?? 'None').trim() || 'None',
        required_chair_room: String(form.required_chair_room ?? '').trim(),
        add_ons: String(form.add_ons ?? '').trim(),
        active: form.active !== false,
      };
      if (editing) {
        await apiClient.put(`/salon/crud/services/${encodeURIComponent(editing.id)}`, payload);
        onMessage('Service updated.');
      } else {
        await apiClient.post('/salon/crud/services', payload);
        onMessage('Service added to menu.');
      }
      setModalOpen(false);
      await load();
      onServicesChanged?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save service.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(record: any) {
    if (!window.confirm(`Delete "${record.data?.service_name ?? 'this service'}" from the menu?`)) return;
    try {
      await apiClient.delete(`/salon/crud/services/${encodeURIComponent(record.id)}`);
      onMessage('Service removed.');
      await load();
      onServicesChanged?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not remove service.');
    }
  }

  async function seedUsStarter() {
    setSaving(true);
    try {
      const res = await apiClient.post('/salon/services/seed-starter');
      onMessage(`Loaded ${res.data?.data?.added ?? 5} editable USD starter services.`);
      await load();
      onServicesChanged?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not load starter services.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Catalog</p>
          <h1 className="salon-display">Service Menu</h1>
          <p className="salon-subhead">
            {isUS
              ? 'USD pricing, duration, turnover buffer, Square protected deposit rules and chair requirements.'
              : 'PKR pricing, duration, turnover buffer, protected deposit rules and chair requirements.'}
          </p>
        </div>
        <div className="salon-dashboard__actions">
          {isUS && services.length === 0 ? (
            <Button variant="secondary" disabled={saving} onClick={seedUsStarter}>
              Load US starter services ($)
            </Button>
          ) : null}
          <Button onClick={openCreate}>+ Add service</Button>
        </div>
      </div>

      <div className="salon-toolbar">
        <Input
          label="Search services"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Bridal, haircut, facial…"
        />
        <div className="salon-toolbar-select">
          <label className="salon-sr-only" htmlFor="service-cat-filter">Filter by category</label>
          <select
            id="service-cat-filter"
            className="salon-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="salon-skeleton-list">{[0, 1, 2].map((i) => <div key={i} className="salon-skeleton" />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="content_cut"
          title="No services yet"
          description="Add your salon services with PKR pricing, duration, buffer and protected deposit rules."
          actionText="Add service"
          onAction={openCreate}
        />
      ) : (
        <div className="salon-table-wrap">
          <table className="salon-table">
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Category</th>
                <th scope="col">Price</th>
                <th scope="col">Duration + buffer</th>
                <th scope="col">Deposit rule</th>
                <th scope="col">Chair / room</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((svc) => {
                const d = svc.data ?? {};
                const style = CATEGORY_STYLE[d.category] ?? CATEGORY_STYLE.Hair;
                return (
                  <tr key={svc.id}>
                    <td>
                      <span className="salon-list-title">{d.service_name || 'Untitled service'}</span>
                      {d.active === false ? <span className="salon-pill salon-pill--neutral">Inactive</span> : null}
                    </td>
                    <td>
                      <span className="salon-category-pill" style={{ background: style.bg, color: style.color, borderColor: style.border }}>
                        {d.category || 'Hair'}
                      </span>
                    </td>
                    <td className="font-mono font-semibold">{formatPrice(d.price_pkr)}</td>
                    <td className="font-mono">{d.duration_min ?? 60}m{Number(d.buffer_min ?? 0) > 0 ? ` + ${d.buffer_min}m` : ''}</td>
                    <td>{d.deposit_rule || 'None'}</td>
                    <td>{d.required_chair_room || 'Any'}</td>
                    <td>
                      <div className="salon-row-actions">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(svc)}>Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => remove(svc)}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit service' : 'Add service'}
        description="Duration + buffer automatically block chair time and prevent double bookings."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-service-form" disabled={saving}>{saving ? 'Saving…' : 'Save service'}</Button>
          </>
        }
      >
        <form id="salon-service-form" onSubmit={save} className="salon-form-grid">
          <Input label="Service name *" value={form.service_name ?? ''} onChange={(e) => setForm((f) => ({ ...f, service_name: e.target.value }))} required />
          <ClaySelect
            label="Category"
            value={form.category ?? 'Hair'}
            options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            onChange={(val) => setForm((f) => ({ ...f, category: val }))}
          />
          <Input label={`Price (${currency})`} type="number" value={form.price_pkr ?? 0} onChange={(e) => setForm((f) => ({ ...f, price_pkr: Number(e.target.value) }))} />
          <Input label="Duration (min)" type="number" value={form.duration_min ?? 60} onChange={(e) => setForm((f) => ({ ...f, duration_min: Number(e.target.value) }))} />
          <Input label="Turnover buffer (min)" type="number" value={form.buffer_min ?? 0} onChange={(e) => setForm((f) => ({ ...f, buffer_min: Number(e.target.value) }))} />
          <Input label="Protected deposit rule" value={form.deposit_rule ?? ''} onChange={(e) => setForm((f) => ({ ...f, deposit_rule: e.target.value }))} placeholder={isUS ? 'e.g. $20, 25%, or None' : 'e.g. 20%, PKR 2000, or None'} />
          <Input
            label="Required chair / room"
            value={form.required_chair_room ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, required_chair_room: e.target.value }))}
            placeholder={chairs.length ? chairs.map((c) => c.name).slice(0, 2).join(', ') : 'Hair Chair / Bridal Room'}
          />
          <Input label="Add-ons / notes" value={form.add_ons ?? ''} onChange={(e) => setForm((f) => ({ ...f, add_ons: e.target.value }))} placeholder="Optional add-ons" />
          <label className="salon-check">
            <input type="checkbox" checked={form.active !== false} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Active on booking menu
          </label>
        </form>
      </Sheet>
    </div>
  );
}
