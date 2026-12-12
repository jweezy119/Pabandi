import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { disputeService } from '../services/api';
import { tokens } from '../design-system';

/**
 * One Sulha case: state, evidence, AI recommendation, arbiter votes, and the
 * actions available. Authorization is the server's job; this page shows the
 * controls and surfaces the API's refusal when the caller is not allowed.
 */

const STATE_LABEL: Record<string, string> = {
  OPEN: 'Open',
  EVIDENCE: 'Evidence',
  REVIEW: 'In review',
  RECOMMENDED: 'AI recommended',
  RESOLVED: 'Resolved',
  APPEALED: 'Appealed',
  CLOSED: 'Closed',
};

const OUTCOME_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  REFUNDED: 'Customer refunded',
  MERCHANT_FAVORED: 'Merchant favored',
  SPLIT: 'Split',
  CANCELLED: 'Cancelled',
};

const cardStyle = {
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
};

const inputStyle = {
  background: 'rgba(0,0,0,0.25)',
  color: tokens.color.text,
  border: '1px solid rgba(255,255,255,0.15)',
};

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl p-4" style={cardStyle}>
      {title && <h2 className="text-sm font-bold mb-3">{title}</h2>}
      {children}
    </section>
  );
}

function EvidenceForm({ onSubmit, busy }: { onSubmit: (urls: string[]) => void; busy: boolean }) {
  const [url, setUrl] = useState('');
  return (
    <div className="flex gap-2">
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://evidence.example/document.pdf"
        className="flex-1 px-3 py-2 rounded-lg text-sm"
        style={inputStyle}
      />
      <button
        onClick={() => {
          if (!url.trim()) return;
          onSubmit([url.trim()]);
          setUrl('');
        }}
        disabled={busy || !url.trim()}
        className="px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
        style={{ background: tokens.color.primary, color: '#0a0a0a' }}
      >
        Add
      </button>
    </div>
  );
}

function VoteForm({ onSubmit, busy }: { onSubmit: (bps: number, reason: string) => void; busy: boolean }) {
  const [bps, setBps] = useState(5000);
  const [reason, setReason] = useState('');
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs" style={{ color: tokens.color.textDim }}>
        <span>Customer refund {100 - bps / 100}%</span>
        <span>Merchant {bps / 100}%</span>
      </div>
      <input
        type="range"
        min={0}
        max={10000}
        step={100}
        value={bps}
        onChange={(e) => setBps(Number(e.target.value))}
        className="w-full"
        aria-label="Merchant share in basis points"
      />
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)"
        className="w-full px-3 py-2 rounded-lg text-sm"
        style={inputStyle}
      />
      <button
        onClick={() => onSubmit(bps, reason)}
        disabled={busy}
        className="px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
        style={{ background: tokens.color.primary, color: '#0a0a0a' }}
      >
        Record vote
      </button>
    </div>
  );
}

function ResolveForm({
  onSubmit,
  busy,
}: {
  onSubmit: (bps: number | undefined, reason: string) => void;
  busy: boolean;
}) {
  const [bps, setBps] = useState('');
  const [reason, setReason] = useState('');
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          value={bps}
          onChange={(e) => setBps(e.target.value.replace(/[^0-9]/g, ''))}
          placeholder="Merchant bps (blank = median of votes)"
          className="flex-1 px-3 py-2 rounded-lg text-sm"
          style={inputStyle}
        />
      </div>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Resolution note"
        className="w-full px-3 py-2 rounded-lg text-sm"
        style={inputStyle}
      />
      <button
        onClick={() => onSubmit(bps ? Number(bps) : undefined, reason)}
        disabled={busy}
        className="px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
        style={{ background: tokens.color.primary, color: '#0a0a0a' }}
      >
        Resolve case
      </button>
    </div>
  );
}

export default function SulhaCasePage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery(['sulha', id], () => disputeService.get(id), {
    enabled: Boolean(id),
    refetchInterval: 15000,
  });

  const dispute = (data as any)?.dispute ?? data;
  const state: string = dispute?.sulhaState ?? 'OPEN';
  const votes: any[] = dispute?.sulhaVotes ?? [];

  const onError = (e: any) => setNotice(e?.response?.data?.error || e?.message || 'Request failed');
  const onSuccess = (message: string) => {
    setNotice(message);
    queryClient.invalidateQueries(['sulha', id]);
  };

  const evidence = useMutation((urls: string[]) => disputeService.addEvidence(id, urls), {
    onSuccess: () => onSuccess('Evidence added.'),
    onError,
  });
  const vote = useMutation(
    (input: { businessBps: number; reason: string }) =>
      disputeService.vote(id, {
        voteForId: input.businessBps >= 5000 ? dispute.userId : dispute.reportedById,
        businessBps: input.businessBps,
        reason: input.reason || undefined,
      }),
    { onSuccess: () => onSuccess('Vote recorded.'), onError },
  );
  const resolve = useMutation(
    (input: { businessBps?: number; reason: string }) => disputeService.resolve(id, input),
    { onSuccess: () => onSuccess('Case resolved.'), onError },
  );
  const appeal = useMutation((reason: string) => disputeService.appeal(id, reason), {
    onSuccess: () => onSuccess('Appeal filed.'),
    onError,
  });
  const recommend = useMutation(() => disputeService.requestRecommendation(id), {
    onSuccess: () => onSuccess('Recommendation ready.'),
    onError,
  });

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto p-6 text-sm" style={{ color: tokens.color.textDim }}>
        Loading case…
      </div>
    );
  }
  if (error || !dispute) {
    return (
      <div className="max-w-4xl mx-auto p-6 text-sm" style={{ color: '#fca5a5' }}>
        Could not load this case.
      </div>
    );
  }

  return (
    <div
      className="max-w-4xl mx-auto p-6 pb-20 space-y-4 font-body"
      style={{ background: tokens.color.background, color: tokens.color.text }}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/contact/arbitration" className="text-xs" style={{ color: tokens.color.textDim }}>
            ← Arbitration
          </Link>
          <h1 className="text-2xl font-black font-headline mt-1">Sulha case</h1>
          <p className="text-xs mt-1" style={{ color: tokens.color.textDim }}>
            {dispute.contextType || 'DISPUTE'} · {dispute.contextId || dispute.id}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="text-xs font-bold px-2 py-1 rounded"
            style={{ background: 'rgba(255,255,255,0.08)' }}
          >
            {STATE_LABEL[state] || state}
          </span>
          <span className="text-xs" style={{ color: tokens.color.textDim }}>
            {OUTCOME_LABEL[dispute.outcome] || dispute.outcome}
          </span>
        </div>
      </header>

      {notice && (
        <div className="text-xs rounded-lg px-3 py-2" style={{ background: 'rgba(255,255,255,0.06)' }}>
          {notice}
        </div>
      )}

      <Card title="What happened">
        <p className="text-sm whitespace-pre-wrap">{dispute.description || 'No description.'}</p>
        <div className="flex flex-wrap gap-4 mt-3 text-xs" style={{ color: tokens.color.textDim }}>
          <span>Filed by: {dispute.reportedById?.slice(0, 12) || 'unknown'}…</span>
          <span>Against: {dispute.userId?.slice(0, 12) || 'unknown'}…</span>
          {dispute.resolutionBps != null && <span>Split: merchant {dispute.resolutionBps / 100}%</span>}
          {dispute.resolutionHash && <span>Receipt: {dispute.resolutionHash.slice(0, 22)}…</span>}
        </div>
      </Card>

      <Card title="AI recommendation (advisory)">
        {dispute.aiReview ? (
          <>
            <pre className="text-xs whitespace-pre-wrap break-words">
              {JSON.stringify(dispute.aiReview, null, 2)}
            </pre>
            {dispute.aiConfidence != null && (
              <p className="text-xs mt-2" style={{ color: tokens.color.textDim }}>
                Confidence: {Math.round(Number(dispute.aiConfidence) * 100)}%
              </p>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between">
            <p className="text-sm" style={{ color: tokens.color.textDim }}>
              No recommendation yet.
            </p>
            <button
              onClick={() => recommend.mutate()}
              disabled={recommend.isLoading}
              className="px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
              style={{ border: '1px solid rgba(255,255,255,0.15)', color: tokens.color.textDim }}
            >
              Generate
            </button>
          </div>
        )}
      </Card>

      <Card title={`Evidence (${dispute.evidenceUrls?.length ?? 0})`}>
        <ul className="space-y-1 text-sm">
          {(dispute.evidenceUrls ?? []).map((url: string) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer" className="underline break-all">
                {url}
              </a>
            </li>
          ))}
          {(dispute.evidenceUrls ?? []).length === 0 && (
            <li className="text-sm" style={{ color: tokens.color.textDim }}>
              Nothing submitted.
            </li>
          )}
        </ul>
        {['OPEN', 'EVIDENCE', 'REVIEW', 'RECOMMENDED'].includes(state) && (
          <div className="mt-3">
            <EvidenceForm onSubmit={(urls) => evidence.mutate(urls)} busy={evidence.isLoading} />
          </div>
        )}
      </Card>

      <Card title={`Arbiter votes (${votes.length})`}>
        {votes.length === 0 ? (
          <p className="text-sm" style={{ color: tokens.color.textDim }}>
            No votes yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {votes.map((voteRow: any) => (
              <li key={voteRow.id} className="flex items-center justify-between text-sm">
                <span>
                  <span className="font-semibold">{voteRow.arbiterId}</span>
                  <span style={{ color: tokens.color.textDim }}> · merchant {voteRow.businessBps / 100}%</span>
                </span>
                <span className="text-xs" style={{ color: tokens.color.textDim }}>
                  {voteRow.reason || new Date(voteRow.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {['EVIDENCE', 'REVIEW', 'RECOMMENDED'].includes(state) && (
        <Card title="Cast a vote (arbiters)">
          <VoteForm onSubmit={(bps, reason) => vote.mutate({ businessBps: bps, reason })} busy={vote.isLoading} />
        </Card>
      )}

      {['REVIEW', 'RECOMMENDED'].includes(state) && (
        <Card title="Resolve (arbiters)">
          <ResolveForm
            onSubmit={(bps, reason) => resolve.mutate({ businessBps: bps, reason })}
            busy={resolve.isLoading}
          />
        </Card>
      )}

      {state === 'RESOLVED' && (
        <Card title="Appeal (parties)">
          <AppealForm onSubmit={(reason) => appeal.mutate(reason)} busy={appeal.isLoading} />
        </Card>
      )}
    </div>
  );
}

function AppealForm({ onSubmit, busy }: { onSubmit: (reason: string) => void; busy: boolean }) {
  const [reason, setReason] = useState('');
  return (
    <div className="flex gap-2">
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why should this be reviewed again?"
        className="flex-1 px-3 py-2 rounded-lg text-sm"
        style={inputStyle}
      />
      <button
        onClick={() => onSubmit(reason)}
        disabled={busy || !reason.trim()}
        className="px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
        style={{ border: '1px solid rgba(255,255,255,0.15)', color: tokens.color.textDim }}
      >
        Appeal
      </button>
    </div>
  );
}
