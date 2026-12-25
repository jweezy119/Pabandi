import { useState, useEffect } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Card } from '../../../components/primitives/Card';
import { Button } from '../../../components/primitives/Button';
import { getAuthToken } from '../../../utils/authToken';



const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const getHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` });

export function WebhooksPage() {
  const businessId = localStorage.getItem('businessId') || '';
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (businessId) {
      loadWebhooks();
      loadDeliveries();
    } else {
      setLoading(false);
    }
  }, [businessId]);

  const loadDeliveries = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/crm/webhook-deliveries`, { headers: getHeaders() });
      if (res.ok) setDeliveries((await res.json()).data || []);
    } catch {
      // Delivery history is diagnostic; the endpoint list still works.
    }
  };

  const retryDelivery = async (id: string) => {
    await fetch(`${API_BASE}/api/v1/crm/webhook-deliveries/${id}/retry`, { method: 'POST', headers: getHeaders() });
    await loadDeliveries();
  };

  const loadWebhooks = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/webhooks?businessId=${businessId}`, { headers: getHeaders() });
      if (res.ok) {
        const body = await res.json();
        setWebhooks(Array.isArray(body) ? body : (body?.data ?? []));
      }
    } finally {
      setLoading(false);
    }
  };

  const addWebhook = async () => {
    const url = prompt('Enter webhook target URL:');
    if (!url) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/webhooks`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ businessId, url, targetUrl: url, events: ['*'], subscribedEvents: ['*'] })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body?.error || body?.message || 'Error adding webhook');
        return;
      }
      loadWebhooks();
    } catch (err) {
      console.error(err);
      alert('Error adding webhook');
    }
  };

  const deleteWebhook = async (id: string) => {
    if (!confirm('Delete this webhook?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/webhooks/${id}`, { method: 'DELETE', headers: getHeaders() });
      if (!res.ok) {
        alert('Error deleting webhook');
        return;
      }
      loadWebhooks();
    } catch (err) {
      console.error(err);
      alert('Error deleting webhook');
    }
  };

  if (loading) return <div className="p-8">Loading...</div>;

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay" >
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="rounded-2xl border border-[var(--warm-sand)] bg-[var(--cream)] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold text-[var(--warm-ink)]">Webhook &amp; Inbound Ingest</p>
            <p className="text-xs text-[var(--soft-stone)]">
              Test signing, rotate the ingest secret and review delivery logs on the channels page. Endpoint subscriptions stay here.
            </p>
          </div>
          <a
            href="/contact/settings/channels#webhook-ingest"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--clay)] px-4 text-sm font-semibold text-[var(--pab-on-accent)]"
          >
            Open ingest page
          </a>
        </div>

        <div className="flex items-center justify-between clay-heading pb-2">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--warm-ink)' }}>Webhooks</h1>
            <p className="text-sm text-[var(--soft-stone)] mt-0.5">Subscribe to system events</p>
          </div>
          <Button variant="primary" icon="add" onClick={addWebhook}>Add Endpoint</Button>
        </div>

        <Card padding="lg">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--warm-sand)]">
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">URL</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Events</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)]">Status</th>
                <th className="pb-3 font-semibold text-[var(--soft-stone)] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--warm-sand)]/50">
              {webhooks.map((w) => (
                <tr key={w.id}>
                  <td className="py-4 font-medium text-[var(--warm-ink)]">{w.targetUrl}</td>
                  <td className="py-4 text-sm text-[var(--soft-stone)]">{w.subscribedEvents.join(', ')}</td>
                  <td className="py-4">
                    <span className={`px-2 py-1 text-xs rounded-full ${w.isActive ? 'bg-[var(--sage)]/10 text-[var(--sage)]' : 'bg-[var(--rose)]/10 text-[var(--rose)]'}`}>
                      {w.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    <Button variant="ghost" onClick={() => deleteWebhook(w.id)}>
                      <span className="material-symbols-outlined text-[var(--rose)]">delete</span>
                    </Button>
                  </td>
                </tr>
              ))}
              {webhooks.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[var(--soft-stone)] italic">No webhooks configured.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card padding="lg">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold" style={{ color: 'var(--warm-ink)' }}>Recent deliveries</h2>
            <Button variant="ghost" onClick={loadDeliveries}>Refresh</Button>
          </div>
          {deliveries.length === 0 && <p className="text-sm text-[var(--soft-stone)]">No deliveries yet.</p>}
          <div className="space-y-2">
            {deliveries.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--warm-sand)] p-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--warm-ink)]">{d.event}</p>
                  <p className="text-xs text-[var(--soft-stone)]">
                    <span className={d.status === 'DELIVERED' ? 'text-[var(--sage)]' : 'text-[var(--dusty-rose)]'}>{d.status}</span>
                    {' · '}{d.attempts} attempt(s) · {new Date(d.createdAt).toLocaleString()}
                    {d.lastError ? ` · ${d.lastError}` : ''}
                  </p>
                </div>
                {d.status !== 'DELIVERED' && (
                  <Button variant="secondary" size="sm" onClick={() => retryDelivery(d.id)}>Retry</Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </DashboardLayout>
  );
}
