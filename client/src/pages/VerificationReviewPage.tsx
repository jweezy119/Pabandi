import React, { useCallback, useEffect, useState } from 'react';
import { passportVerificationService } from '../services/api';

const TYPE_LABELS: Record<string, string> = {
  BUSINESS_REGISTRATION: 'Business registration',
  TRADE_LICENSE: 'Trade licence',
  STATE_LICENSE: 'State licence',
  INSURANCE_COI: 'Certificate of insurance',
  IDENTITY_KYB: 'Business identity / KYB',
  IDENTITY_DOCUMENT: 'Identity document',
  SANCTIONS_DEBARMENT: 'Sanctions/debarment screen',
  PUBLIC_DOCKET_LIEN: 'Public docket/lien record',
};

const STATUSES = ['VERIFIED', 'REJECTED', 'REVOKED'];
const METHODS = ['MANUAL_REGISTRY_LOOKUP', 'DOCUMENT_REVIEW', 'OSINT_PUBLIC_RECORD', 'PLATFORM_SIGNAL'];

const ReviewPage: React.FC = () => {
  const [queue, setQueue] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    status: 'VERIFIED',
    method: 'MANUAL_REGISTRY_LOOKUP',
    expiresAt: '',
    sourceUrl: '',
    sourceSnapshotHash: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await passportVerificationService.queue({});
      setQueue(res.data?.data ?? res.data ?? []);
    } catch (e: any) {
      setError(e.message || 'Failed to load review queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = async (id: string) => {
    setError('');
    const row = queue.find((r) => r.id === id);
    if (row?.legacyHashOnly) {
      setSelected({
        evidence: {
          ...row,
          id: row.id,
          identifierNumber: null,
          issuer: null,
          jurisdiction: null,
          checkedAt: null,
          expiresAt: null,
        },
        audit: [],
      });
      setForm((prev) => ({ ...prev, status: 'PENDING', notes: row.notes ?? '' }));
      return;
    }
    try {
      const res = await passportVerificationService.detail(id);
      const data = res.data?.data ?? res.data;
      setSelected(data);
      setForm((prev) => ({
        ...prev,
        status: data?.evidence?.status ?? 'VERIFIED',
        notes: data?.evidence?.notes ?? '',
      }));
    } catch (e: any) {
      setError(e.message || 'Failed to load item');
    }
  };

  const submit = async () => {
    if (!selected) return;
    setSaving(true);
    setError('');
    try {
      await passportVerificationService.result(selected.evidence.id, {
        status: form.status,
        method: form.method,
        expiresAt: form.expiresAt || null,
        sourceUrl: form.sourceUrl || null,
        sourceSnapshotHash: form.sourceSnapshotHash || null,
        notes: form.notes || null,
      });
      setSelected(null);
      await load();
    } catch (e: any) {
      setError(e.message || 'Failed to save review');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async () => {
    if (!selected) return;
    const reason = window.prompt('Reason for revocation:');
    if (!reason) return;
    setSaving(true);
    setError('');
    try {
      await passportVerificationService.revoke(selected.evidence.id, reason);
      setSelected(null);
      await load();
    } catch (e: any) {
      setError(e.message || 'Failed to revoke');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-8" style={{ background: 'var(--bg, #0b0b0f)', color: 'var(--fg, #f2f2f2)' }}>
      <div className="mx-auto max-w-6xl">
        <header className="mb-4">
          <h1 className="text-xl font-bold">Verification review</h1>
          <p className="mt-1 text-xs opacity-70">
            Manual review queue. Approve or reject evidence against the vertical/jurisdiction requirements.
            Server-side role checks apply: only operators and admins can write.
          </p>
        </header>

        {error && (
          <div className="mb-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs">
            {error}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <section className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <h2 className="mb-2 text-sm font-semibold">Queue</h2>
            {loading ? (
              <p className="text-xs opacity-70">Loading…</p>
            ) : queue.length === 0 ? (
              <p className="text-xs opacity-70">No items in this view.</p>
            ) : (
              <ul className="space-y-2">
                {queue.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => open(row.id)}
                      className="w-full rounded-xl border border-white/10 p-3 text-left hover:bg-white/5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium">
                          {row.holder?.name ?? row.holderId}
                        </span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase">
                          {row.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs opacity-70">
                        {TYPE_LABELS[row.type] ?? row.type}
                        {row.jurisdiction ? ` · ${row.jurisdiction}` : ''}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <h2 className="mb-2 text-sm font-semibold">Item detail</h2>
            {!selected ? (
              <p className="text-xs opacity-70">Select an item to record a result.</p>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-semibold">
                    {TYPE_LABELS[selected.evidence?.type] ?? selected.evidence?.type}
                  </p>
                  <p className="text-xs opacity-70">
                    Holder: {selected.holder?.name ?? selected.evidence?.holderId} · Status:{' '}
                    {selected.evidence?.status}
                  </p>
                  {selected.evidence?.identifierNumber && (
                    <p className="text-xs opacity-70">
                      Identifier on file: {selected.evidence.identifierNumber}
                    </p>
                  )}
                </div>

                {selected.audit?.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-xs opacity-80">Audit trail</summary>
                    <ul className="mt-2 space-y-1 text-[11px] opacity-80">
                      {selected.audit.map((entry: any) => (
                        <li key={entry.id}>
                          {new Date(entry.createdAt).toLocaleString()} · {entry.action} ·{' '}
                          {entry.fromStatus ?? '—'} → {entry.toStatus}
                          {entry.reviewerId ? ` · ${entry.reviewerId}` : ''}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs">
                    Status
                    <select
                      className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                      value={form.status}
                      onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
                    >
                      {STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs">
                    Method
                    <select
                      className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                      value={form.method}
                      onChange={(e) => setForm((prev) => ({ ...prev, method: e.target.value }))}
                    >
                      {METHODS.map((method) => (
                        <option key={method} value={method}>
                          {method}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs">
                    Expires at
                    <input
                      type="date"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                      value={form.expiresAt}
                      onChange={(e) => setForm((prev) => ({ ...prev, expiresAt: e.target.value }))}
                    />
                  </label>
                  <label className="text-xs">
                    Source URL
                    <input
                      className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                      value={form.sourceUrl}
                      onChange={(e) => setForm((prev) => ({ ...prev, sourceUrl: e.target.value }))}
                      placeholder="https://"
                    />
                  </label>
                </div>

                <label className="text-xs">
                  Snapshot hash (private storage)
                  <input
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                    value={form.sourceSnapshotHash}
                    onChange={(e) => setForm((prev) => ({ ...prev, sourceSnapshotHash: e.target.value }))}
                  />
                </label>

                <label className="text-xs">
                  Notes
                  <textarea
                    className="mt-1 w-full rounded-lg border border-white/15 bg-black/20 p-2"
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  />
                </label>

                {selected.evidence?.legacyHashOnly && (
                  <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs">
                    Legacy hash-only record: no evidence row exists yet. Ask the business owner to submit
                    registration and insurance evidence, then return to review it here.
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving || Boolean(selected.evidence?.legacyHashOnly)}
                    onClick={submit}
                    className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save result'}
                  </button>
                  <button
                    type="button"
                    disabled={saving || Boolean(selected.evidence?.legacyHashOnly)}
                    onClick={revoke}
                    className="rounded-xl border border-red-300/40 px-3 py-2 text-xs font-semibold text-red-200 disabled:opacity-50"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default ReviewPage;