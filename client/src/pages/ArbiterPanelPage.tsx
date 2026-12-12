import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { disputeService } from '../services/api';
import { tokens } from '../design-system';

/**
 * Arbitration operations: the open queue and the arbiter roster.
 *
 * Onboarding is admin-only on the server; this page shows the form to everyone
 * and surfaces the API refusal, rather than guessing the caller's role.
 */

const cardStyle = {
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
};

const inputStyle = {
  background: 'rgba(0,0,0,0.25)',
  color: tokens.color.text,
  border: '1px solid rgba(255,255,255,0.15)',
};

export default function ArbiterPanelPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [userId, setUserId] = useState('');
  const [expertise, setExpertise] = useState('');

  const queueQuery = useQuery(['sulha-queue'], () => disputeService.queue(), {
    refetchInterval: 15000,
  });
  const arbitersQuery = useQuery(['sulha-arbiters'], () => disputeService.arbiters());

  const queue = (queueQuery.data as any)?.queue ?? [];
  const arbiters = (arbitersQuery.data as any)?.arbiters ?? [];

  const onError = (e: any) => setNotice(e?.response?.data?.error || e?.message || 'Request failed');
  const refresh = () => {
    queryClient.invalidateQueries(['sulha-queue']);
    queryClient.invalidateQueries(['sulha-arbiters']);
  };

  const register = useMutation(
    () =>
      disputeService.registerArbiter({
        userId,
        expertise: expertise
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      }),
    {
      onSuccess: () => {
        setNotice('Arbiter onboarded.');
        setUserId('');
        setExpertise('');
        refresh();
      },
      onError,
    },
  );

  const deactivate = useMutation((id: string) => disputeService.deactivateArbiter(id), {
    onSuccess: () => {
      setNotice('Arbiter deactivated.');
      refresh();
    },
    onError,
  });

  return (
    <div
      className="max-w-4xl mx-auto p-6 pb-20 space-y-4 font-body"
      style={{ background: tokens.color.background, color: tokens.color.text }}
    >
      <header>
        <h1 className="text-3xl font-black font-headline tracking-tight">Arbitration panel</h1>
        <p className="text-sm mt-2" style={{ color: tokens.color.textDim }}>
          Review open Sulha cases and manage who may rule on them.
        </p>
      </header>

      {notice && (
        <div className="text-xs rounded-lg px-3 py-2" style={{ background: 'rgba(255,255,255,0.06)' }}>
          {notice}
        </div>
      )}

      <section className="rounded-2xl p-4" style={cardStyle}>
        <h2 className="text-sm font-bold mb-3">Open queue ({queue.length})</h2>
        {queue.length === 0 ? (
          <p className="text-sm" style={{ color: tokens.color.textDim }}>
            No open cases.
          </p>
        ) : (
          <ul className="space-y-2">
            {queue.map((item: any) => (
              <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                <Link to={`/sulha/${item.id}`} className="underline truncate">
                  {(item.description || item.id).slice(0, 90)}
                </Link>
                <span className="text-xs whitespace-nowrap" style={{ color: tokens.color.textDim }}>
                  {item.sulhaState} · {item.contextType || 'CASE'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl p-4" style={cardStyle}>
        <h2 className="text-sm font-bold mb-3">Arbiters ({arbiters.length})</h2>
        {arbiters.length === 0 ? (
          <p className="text-sm" style={{ color: tokens.color.textDim }}>
            Nobody onboarded yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {arbiters.map((arbiter: any) => (
              <li key={arbiter.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate">
                  {arbiter.user?.email || arbiter.userId}
                  {arbiter.expertise?.length ? (
                    <span className="text-xs" style={{ color: tokens.color.textDim }}>
                      {' '}· {arbiter.expertise.join(', ')}
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2 text-xs whitespace-nowrap">
                  <span style={{ color: arbiter.active ? '#86efac' : tokens.color.textDim }}>
                    {arbiter.active ? 'active' : 'inactive'}
                  </span>
                  {arbiter.active && (
                    <button
                      onClick={() => deactivate.mutate(arbiter.userId)}
                      className="px-2 py-1 rounded"
                      style={{ border: '1px solid rgba(255,255,255,0.15)' }}
                    >
                      Deactivate
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl p-4" style={cardStyle}>
        <h2 className="text-sm font-bold mb-3">Onboard an arbiter (admin)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="User id"
            className="px-3 py-2 rounded-lg text-sm"
            style={inputStyle}
          />
          <input
            value={expertise}
            onChange={(e) => setExpertise(e.target.value)}
            placeholder="Expertise, comma separated"
            className="px-3 py-2 rounded-lg text-sm"
            style={inputStyle}
          />
        </div>
        <button
          onClick={() => register.mutate()}
          disabled={register.isLoading || !userId.trim()}
          className="mt-3 px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
          style={{ background: tokens.color.primary, color: '#0a0a0a' }}
        >
          {register.isLoading ? 'Onboarding…' : 'Onboard'}
        </button>
      </section>
    </div>
  );
}
