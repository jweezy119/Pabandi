import React from 'react';
import { Button } from '../primitives/Button';
import {
  SETTLEMENT_STAGES, deriveSettlementStage, settlementIssue, stageIndex, stageLabel,
  type SettlementBooking, type RecoveryAction,
} from '../../config/settlementStages';

interface Props {
  booking: SettlementBooking;
  onRefresh?: () => void;
  onPayDeposit?: () => void;
  onDispute?: () => void;
}

/**
 * The first thing a customer sees on a booking: where their money is and what
 * happens next. Pure UI — it never invents a state the API did not return.
 */
export function SettlementTimeline({ booking, onRefresh, onPayDeposit, onDispute }: Props) {
  const stage = deriveSettlementStage(booking);
  const issue = settlementIssue(booking, stage);
  const current = stageIndex(stage);
  const terminal = stage === 'refunded' || stage === 'disputed';

  function actionFor(action: RecoveryAction) {
    if (action === 'pay_deposit' && onPayDeposit) {
      return <Button size="sm" variant="primary" onClick={onPayDeposit}>Pay deposit</Button>;
    }
    if (action === 'refresh' && onRefresh) {
      return <Button size="sm" variant="secondary" onClick={onRefresh}>Refresh status</Button>;
    }
    if (action === 'dispute' && onDispute) {
      return <Button size="sm" variant="secondary" onClick={onDispute}>Tell us what happened</Button>;
    }
    return null;
  }

  return (
    <section className="rounded-2xl border border-[var(--pab-border)] bg-[var(--pab-surface)] p-4 sm:p-5" aria-label="Settlement progress">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--pab-muted)]">Your deposit</p>
          <h2 className="text-lg font-bold text-[var(--pab-text)]">{stageLabel(stage)}</h2>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
            terminal
              ? 'bg-[var(--pab-warning)]/15 text-[var(--pab-text)]'
              : 'bg-[var(--pab-success)]/15 text-[var(--pab-text)]'
          }`}
        >
          {terminal ? 'Needs attention' : 'On track'}
        </span>
      </div>

      {issue && (
        <div
          role={issue.code === 'manual_review' || issue.code === 'refunded' ? 'note' : 'alert'}
          className="mb-5 rounded-xl border border-[var(--pab-border)] bg-[var(--pab-bg)] p-3"
        >
          <p className="text-sm font-semibold text-[var(--pab-text)]">{issue.title}</p>
          <p className="text-xs mt-1 text-[var(--pab-muted)]">{issue.body}</p>
          <div className="mt-3">{actionFor(issue.action)}</div>
        </div>
      )}

      <ol className="space-y-3">
        {SETTLEMENT_STAGES.map((item, index) => {
          const done = current > index || stage === 'released';
          const active = current === index && !terminal;
          const isLast = index === SETTLEMENT_STAGES.length - 1;
          return (
            <li key={item.id} className={`clay-timeline-row flex gap-3 ${isLast ? '' : 'pb-3 border-b border-[var(--pab-border)]'}`}>
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  done
                    ? 'bg-[var(--pab-success)] text-[var(--pab-on-accent)]'
                    : active
                      ? 'bg-[var(--pab-accent)] text-[var(--pab-on-accent)]'
                      : 'bg-[var(--pab-bg)] text-[var(--pab-muted)] border border-[var(--pab-border)]'
                }`}
              >
                {done ? '✓' : index + 1}
              </span>
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${active || done ? 'text-[var(--pab-text)]' : 'text-[var(--pab-muted)]'}`}>
                  {item.title}
                </p>
                <p className="text-xs text-[var(--pab-muted)] mt-0.5">{item.description}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {(terminal || stage === 'released') && (
        <p className="mt-4 text-[11px] text-[var(--pab-muted)]">
          {stage === 'released' && booking.escrow?.settledAt
            ? `Settled ${new Date(booking.escrow.settledAt).toLocaleString()}.`
            : 'You will get a notification if anything changes.'}
        </p>
      )}
    </section>
  );
}
