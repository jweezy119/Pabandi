import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GoalsWidget, StatsOverviewWidget } from './dashboardWidgets';
import type { DashboardData } from './useDashboardData';

/**
 * The server can return a partial stats object (a field it stopped sending, a
 * failed sub-query). `undefined.toLocaleString()` used to take the whole
 * ContactOS dashboard down with it, so the widgets must render a missing
 * figure as zero.
 */
function partialStats(): DashboardData {
  return {
    loading: false,
    stats: {
      activeClients: undefined,
      totalJobs: undefined,
      completedJobs: undefined,
      monthlyRevenue: undefined,
      monthlyExpenses: undefined,
      payrollCosts: undefined,
    },
  } as unknown as DashboardData;
}

describe('dashboard widgets with partial stats', () => {
  it('renders the overview without crashing', () => {
    render(<StatsOverviewWidget data={partialStats()} />);
    expect(screen.getByText('Active clients')).toBeTruthy();
    expect(screen.getAllByText('$0').length).toBeGreaterThan(0);
  });

  it('renders the goals widget without crashing', () => {
    render(<GoalsWidget data={partialStats()} />);
    expect(screen.getByText('Net')).toBeTruthy();
    expect(screen.getAllByText('$0').length).toBeGreaterThan(0);
  });
});
