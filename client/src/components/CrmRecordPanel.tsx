import React, { useCallback, useEffect, useMemo, useState } from 'react';

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000') as string;
const STAGES = ['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];

type Item = {
  id: string;
  type: 'activity' | 'work_order' | 'invoice' | 'deal' | 'next_step' | 'audit';
  title: string;
  occurredAt: string;
  href?: string;
};

const TYPE_LABEL: Record<string, string> = {
  activity: 'Activity',
  work_order: 'Job',
  invoice: 'Invoice',
  deal: 'Deal',
  next_step: 'Next step',
  audit: 'Audit',
};

async function api(path: string, options: RequestInit & { token?: string } = {}) {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* keep null */
  }
  return { ok: res.ok, status: res.status, json };
}

function errorMessage(json: any, fallback: string) {
  return json?.message || json?.error?.message || json?.error || fallback;
}

export default function CrmRecordPanel({ subjectType, id }: { subjectType: string; id: string }) {
  const [token, setToken] = useState<string>('');
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nextStep, setNextStep] = useState({ text: '', owner: '', due: '' });
  const [stage, setStage] = useState('LEAD');
  const [busy, setBusy] = useState('');
  const [actionNote, setActionNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api(`/api/v1/crm/next/timeline/${subjectType}/${id}`, { token });
      if (!res.ok) throw new Error(errorMessage(res.json, 'Could not load timeline'));
      setItems(res.json.data ?? []);
    } catch (e: any) {
      setError(e.message ?? 'Could not load timeline');
    } finally {
      setLoading(false);
    }
  }, [id, subjectType, token]);

  useEffect(() => {
    // The auth store is read at call time so a refreshed token is picked up.
    const read = () => {
      try {
        const raw = localStorage.getItem('auth-storage');
        if (raw) {
          const parsed = JSON.parse(raw);
          setToken(parsed?.state?.token ?? parsed?.token ?? '');
        }
      } catch {
        /* ignore */
      }
    };
    read();
    load();
  }, [load]);

  const submitNextStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('next-step');
    setError('');
    const res = await api('/api/v1/crm/next/next-step', {
      method: 'PUT',
      token,
      body: JSON.stringify({
        subjectType,
        subjectId: id,
        nextStepText: nextStep.text || null,
        nextStepOwnerId: nextStep.owner || null,
        nextStepDate: new Date(nextStep.due).toISOString(),
      }),
    });
    setBusy('');
    if (!res.ok) {
      setError(errorMessage(res.json, 'Could not save the next step'));
      return;
    }
    setNextStep({ text: '', owner: '', due: '' });
    load();
  };

  const changeStage = async (next: string) => {
    setBusy('stage');
    setError('');
    const res = await api(`/api/v1/crm/next/deals/${id}/stage`, {
      method: 'POST',
      token,
      body: JSON.stringify({ stage: next }),
    });
    setBusy('');
    if (!res.ok) {
      setError(errorMessage(res.json, 'Could not change stage'));
      return;
    }
    setStage(next);
    load();
  };

  const runAction = async (action: 'logCall' | 'book' | 'quote' | 'invoice') => {
    setBusy(action);
    setError('');
    const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const body: any = {
      subjectType,
      subjectId: id,
      note: actionNote || undefined,
      description: actionNote || 'Booked from CRM',
    };
    if (action === 'quote') body.stage = 'PROPOSAL';
    if (action === 'invoice') body.amount = 0;
    const res = await api(`/api/v1/crm/next/actions/${action}`, {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
    });
    setBusy('');
    if (!res.ok) {
      setError(errorMessage(res.json, action === 'logCall' ? 'Could not log the call' : 'Action failed'));
      return;
    }
    setActionNote('');
    load();
  };

  const grouped = useMemo(() => items, [items]);
  const upcoming = useMemo(() => items.filter((i) => i.type === 'next_step'), [items]);

  return (
    <div className="space-y-4" data-crm-record-panel>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">Timeline</h3>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
          Activity, jobs, invoices, deals and next steps for this record.
        </p>
        {loading ? (
          <p className="mt-3 text-xs text-[var(--muted-foreground)]">Loading…</p>
        ) : grouped.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--muted-foreground)]">No activity yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {grouped.slice(0, 30).map((i) => (
              <li key={i.id} className="flex items-start gap-2 text-sm">
                <span className="mt-0.5 shrink-0 rounded bg-[var(--muted)] px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">
                  {TYPE_LABEL[i.type] ?? i.type}
                </span>
                <span className="min-w-0">
                  <span className="text-[var(--foreground)]">{i.title}</span>
                  <span className="ml-2 text-xs text-[var(--muted-foreground)]">
                    {new Date(i.occurredAt).toLocaleString()}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <form onSubmit={submitNextStep} className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <h4 className="text-sm font-semibold text-[var(--foreground)]">Next step</h4>
          <input
            value={nextStep.text}
            onChange={(e) => setNextStep((s) => ({ ...s, text: e.target.value }))}
            placeholder="What happens next?"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={nextStep.owner}
              onChange={(e) => setNextStep((s) => ({ ...s, owner: e.target.value }))}
              placeholder="Owner"
              className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
            />
            <input
              type="datetime-local"
              value={nextStep.due}
              onChange={(e) => setNextStep((s) => ({ ...s, due: e.target.value }))}
              className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
            />
          </div>
          <button type="submit" disabled={busy === 'next-step' || !nextStep.due} className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-[var(--accent-foreground)] disabled:opacity-50">
            Save next step
          </button>
        </form>

        {subjectType === 'deal' && (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h4 className="text-sm font-semibold text-[var(--foreground)]">Pipeline stage</h4>
            <select value={stage} onChange={(e) => changeStage(e.target.value)} disabled={busy === 'stage'} className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm">
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <p className="text-xs text-[var(--muted-foreground)]">Only allowed transitions are accepted; invalid moves return 409.</p>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <h4 className="text-sm font-semibold text-[var(--foreground)]">Actions</h4>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            placeholder="Note (optional)"
            className="min-w-[12rem] flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
          />
          <button onClick={() => runAction('logCall')} disabled={!!busy} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-50">
            Log call
          </button>
          <button onClick={() => runAction('book')} disabled={!!busy} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-50">
            Book
          </button>
          <button onClick={() => runAction('quote')} disabled={!!busy} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-50">
            Quote
          </button>
          <button onClick={() => runAction('invoice')} disabled={!!busy} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm disabled:opacity-50">
            Invoice
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">Each action sends an Idempotency-Key; retries return the original result.</p>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {upcoming.length > 0 && (
        <p className="text-xs text-[var(--muted-foreground)]">
          {upcoming.length} upcoming next step{upcoming.length === 1 ? '' : 's'}.
        </p>
      )}
    </div>
  );
}