import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SettlementTimeline } from './SettlementTimeline';
import {
  deriveSettlementStage, settlementIssue, stageLabel,
} from '../../config/settlementStages';

describe('settlement stage derivation', () => {
  it('uses the authoritative escrow state and falls back safely', () => {
    expect(deriveSettlementStage({ escrow: { status: 'conditions_met' }, depositPaid: false })).toBe('conditions_met');
    expect(deriveSettlementStage({ escrow: { status: 'in_progress' } })).toBe('funded');
    expect(deriveSettlementStage({ escrowStatus: 'released' })).toBe('released');
    expect(deriveSettlementStage({ depositPaid: true })).toBe('funded');
    expect(deriveSettlementStage({ depositStatus: 'waived' })).toBe('refunded');
    expect(deriveSettlementStage({})).toBe('draft');
  });

  it('never claims funds are held when payment failed', () => {
    expect(settlementIssue({ depositStatus: 'failed' }, 'draft')?.code).toBe('payment_failed');
    expect(settlementIssue({ depositPaid: true, escrow: null }, 'draft')?.code).toBe('escrow_pending');
    expect(settlementIssue({ status: 'no_show' }, 'released')?.code).toBe('no_show');
    expect(settlementIssue({ escrow: { status: 'disputed' } }, 'disputed')?.action).toBe('dispute');
    expect(settlementIssue({ escrow: { status: 'released' } }, 'released')).toBeNull();
  });
});

describe('SettlementTimeline', () => {
  it('shows the current stage first with plain-language copy', () => {
    render(<SettlementTimeline booking={{ escrow: { status: 'funded' }, depositAmount: 50 }} />);
    expect(screen.getByLabelText('Settlement progress')).toBeTruthy();
    expect(screen.getAllByText('Deposit held safely').length).toBeGreaterThan(0);
    expect(screen.getByText(/not charged yet/i)).toBeTruthy();
    expect(screen.getByText('On track')).toBeTruthy();
  });

  it('surfaces a recovery action for a failed deposit', async () => {
    const onPayDeposit = vi.fn();
    render(<SettlementTimeline booking={{ depositStatus: 'failed' }} onPayDeposit={onPayDeposit} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/did not go through/i)).toBeTruthy();
    screen.getByText('Pay deposit').click();
    expect(onPayDeposit).toHaveBeenCalledOnce();
  });

  it('does not offer action on a terminal refund', () => {
    render(<SettlementTimeline booking={{ escrow: { status: 'refunded' } }} onDispute={vi.fn()} />);
    expect(screen.getByText(stageLabel('refunded'))).toBeTruthy();
    expect(screen.queryByText('Pay deposit')).toBeNull();
    expect(screen.queryByText('Tell us what happened')).toBeNull();
  });
});
