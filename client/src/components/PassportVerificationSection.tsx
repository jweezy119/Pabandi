import React from 'react';

export interface VerificationItem {
  type: string;
  label: string;
  issuer: string | null;
  jurisdiction: string | null;
  status: string;
  checkedAt: string | null;
  expiresAt: string | null;
  sourceLabel: string;
}

export interface VerificationSummary {
  holderType: 'BUSINESS' | 'USER' | 'WORKER';
  holderId: string;
  displayName: string;
  vertical: string | null;
  region: string | null;
  compliance: {
    status: 'VERIFIED' | 'INCOMPLETE' | 'PENDING' | 'EXPIRED' | 'REVOKED';
    checkedAt: string;
    items: VerificationItem[];
  };
  quality: {
    onTimeRate: number | null;
    completionRate: number | null;
    disputeRate: number | null;
    reliabilityScore: number | null;
    rating: number | null;
    reviewCount: number;
  };
  noRecordStatement: string | null;
  generatedAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  VERIFIED: 'Verified',
  PENDING: 'In review',
  UNVERIFIED: 'Not verified',
  EXPIRED: 'Expired',
  REVOKED: 'Revoked',
  REJECTED: 'Rejected',
};

const STATUS_STYLES: Record<string, string> = {
  VERIFIED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-900 border-amber-200',
  UNVERIFIED: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  EXPIRED: 'bg-red-50 text-red-800 border-red-200',
  REVOKED: 'bg-red-50 text-red-800 border-red-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
};

const COMPLIANCE_LABELS: Record<string, string> = {
  VERIFIED: 'Verification complete for the items on file',
  PENDING: 'Some verification is still in review',
  EXPIRED: 'Some verification has expired',
  REVOKED: 'Some verification has been revoked',
  INCOMPLETE: 'No verified items on file yet',
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Presentational passport section. The data must already be the redacted public
 * summary: no identifiers, document images, snapshot keys, or reviewer fields.
 */
export const PassportVerificationSection: React.FC<{ summary: VerificationSummary | null; loading?: boolean }> = ({
  summary,
  loading,
}) => {
  if (loading) {
    return (
      <div className="mt-5 rounded-2xl border border-outline-variant/20 bg-surface-container-low p-4 animate-pulse">
        <div className="h-4 w-40 bg-surface-container rounded" />
        <div className="mt-3 h-3 w-full bg-surface-container rounded" />
      </div>
    );
  }

  if (!summary) return null;

  const items = summary.compliance.items ?? [];

  return (
    <div className="mt-5 rounded-2xl border border-outline-variant/20 bg-surface-container-low p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">Verification</h3>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            STATUS_STYLES[summary.compliance.status] ?? STATUS_STYLES.UNVERIFIED
          }`}
        >
          {COMPLIANCE_LABELS[summary.compliance.status] ?? summary.compliance.status}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-on-surface-variant">
        What Pabandi or its reviewers checked, when, and until when. Last updated{' '}
        {formatDate(summary.compliance.checkedAt)}.
      </p>

      {items.length === 0 ? (
        <p className="mt-3 text-xs text-on-surface-variant">No verification on file yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.type} className="rounded-xl bg-white/60 p-3 border border-outline-variant/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="text-[11px] text-on-surface-variant">
                    {[item.issuer, item.jurisdiction].filter(Boolean).join(' · ') || 'Issuer not provided'}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    STATUS_STYLES[item.status] ?? STATUS_STYLES.UNVERIFIED
                  }`}
                >
                  {STATUS_LABELS[item.status] ?? item.status}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">
                <span>Checked {formatDate(item.checkedAt)}</span>
                <span>Expires {formatDate(item.expiresAt)}</span>
                <span>Source: {item.sourceLabel}</span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {summary.noRecordStatement && (
        <p className="mt-3 rounded-xl bg-sky-wash/40 p-3 text-[11px] text-on-surface-variant">
          {summary.noRecordStatement}
        </p>
      )}

      <div className="mt-3 border-t border-outline-variant/20 pt-3">
        <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Quality</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-on-surface-variant">
          {summary.quality.rating !== null && summary.quality.rating !== undefined && (
            <span>Rating {summary.quality.rating}/5</span>
          )}
          <span>{summary.quality.reviewCount} reviews</span>
          {summary.quality.disputeRate !== null && summary.quality.disputeRate !== undefined && (
            <span>Dispute rate {Math.round(summary.quality.disputeRate * 100)}%</span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-on-surface-variant">
          Platform signals from Pabandi jobs and reviews. They are not licence, insurance, or identity checks.
        </p>
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-on-surface-variant">
        Verification reflects a records or document check by Pabandi or its reviewers on the dates shown. It is
        not a background check, not a guarantee of coverage or competence, and not a legal clearance. A missing
        record is not a clean record.
      </p>
    </div>
  );
};

export default PassportVerificationSection;