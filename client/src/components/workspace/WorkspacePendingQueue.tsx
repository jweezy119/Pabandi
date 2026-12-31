import { useState } from 'react';
import { Button, EmptyState } from '../primitives';
import { formatWorkspaceMoney, type WorkspaceCurrency } from '../../config/verticalWorkspaces';

export interface WorkspacePendingItem {
  id: string;
  title: string;
  subtitle?: string;
  clientName: string;
  amount: number;
  currency?: WorkspaceCurrency;
  status: string;
  paymentRail?: string;
  refCode?: string;
  magicLinkPath?: string;
  createdAt?: string;
}

export interface WorkspacePendingQueueProps {
  heading?: string;
  subtext?: string;
  items: WorkspacePendingItem[];
  currency: WorkspaceCurrency;
  onConfirm: (item: WorkspacePendingItem) => Promise<void> | void;
  onReject?: (item: WorkspacePendingItem) => Promise<void> | void;
  onOpenItem?: (item: WorkspacePendingItem) => void;
  onCopyMagicLink?: (item: WorkspacePendingItem) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

const pillClass = (status: string) => {
  const s = status.toUpperCase();
  if (['CONFIRMED', 'PAID', 'APPROVED'].includes(s)) return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (['REJECTED', 'CANCELLED', 'DISPUTED'].includes(s)) return 'border-rose-200 bg-rose-50 text-rose-800';
  return 'border-amber-200 bg-amber-50 text-amber-900';
};

export default function WorkspacePendingQueue({
  heading = 'Pending Deposits & Approvals',
  subtext = 'Review submitted deposits, estimate approvals, and offline payment receipts. Confirmations are atomic and idempotent.',
  items,
  currency,
  onConfirm,
  onReject,
  onOpenItem,
  onCopyMagicLink,
  emptyTitle = 'No pending deposits or approvals',
  emptyDescription = 'All deposits and approvals are up to date. New requests will appear here automatically.',
}: WorkspacePendingQueueProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleConfirm(item: WorkspacePendingItem) {
    setBusyId(item.id);
    try {
      await onConfirm(item);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(item: WorkspacePendingItem) {
    if (!onReject) return;
    setBusyId(item.id);
    try {
      await onReject(item);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Protected Deposits</p>
          <h1 className="salon-display">{heading}</h1>
          <p className="salon-subhead">{subtext}</p>
        </div>
        <span className="salon-pill salon-pill--neutral">{items.length} pending</span>
      </div>

      {items.length === 0 ? (
        <EmptyState icon="verified" title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="grid gap-3">
          {items.map((item) => {
            const busy = busyId === item.id;
            return (
              <section key={item.id} className="salon-card p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[var(--salon-ink)] truncate">{item.title}</h2>
                      <span className={`salon-pill salon-pill--status ${pillClass(item.status)}`}>
                        {item.status.replace(/_/g, ' ')}
                      </span>
                      {item.paymentRail ? (
                        <span className="salon-pill salon-pill--neutral">{item.paymentRail}</span>
                      ) : null}
                    </div>
                    <p className="text-sm text-[var(--salon-muted)]">
                      {item.clientName}
                      {item.subtitle ? ` · ${item.subtitle}` : ''}
                      {item.refCode ? ` · Ref ${item.refCode}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono text-base font-bold text-[var(--salon-ink)] mr-2">
                      {formatWorkspaceMoney(item.amount, item.currency || currency)}
                    </span>
                    {onCopyMagicLink && item.magicLinkPath ? (
                      <Button variant="ghost" onClick={() => onCopyMagicLink(item)} disabled={busy}>
                        Copy link
                      </Button>
                    ) : null}
                    {onOpenItem ? (
                      <Button variant="secondary" onClick={() => onOpenItem(item)} disabled={busy}>
                        Details
                      </Button>
                    ) : null}
                    {onReject ? (
                      <Button variant="ghost" onClick={() => void handleReject(item)} disabled={busy}>
                        Needs retry
                      </Button>
                    ) : null}
                    <Button onClick={() => void handleConfirm(item)} disabled={busy}>
                      {busy ? 'Confirming…' : 'Confirm deposit'}
                    </Button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
