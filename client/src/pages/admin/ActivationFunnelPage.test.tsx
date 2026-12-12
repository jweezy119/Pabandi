import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { apiClient } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import ActivationFunnelPage from './ActivationFunnelPage';

const funnel = {
  windowDays: 30,
  since: '2026-11-12T00:00:00.000Z',
  steps: [
    { id: 'signup_started', label: 'Signup started', source: 'event', unit: 'users', count: 100, conversionFromPrevious: null, dropOff: null },
    { id: 'account_created', label: 'Account created', source: 'database', unit: 'users', count: 80, conversionFromPrevious: 80, dropOff: 20 },
    { id: 'escrow_released', label: 'Escrow released (activated)', source: 'database', unit: 'events', count: 8, conversionFromPrevious: 10, dropOff: 72 },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/funnel']}>
        <ActivationFunnelPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function signIn(role: 'ADMIN' | 'CUSTOMER') {
  useAuthStore.setState({
    user: { id: 'u1', email: 'a@example.com', role, firstName: 'A', lastName: 'B' } as never,
    token: 't',
    isAuthenticated: true,
  } as never);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  useAuthStore.setState({ user: null, token: null, isAuthenticated: false } as never);
});

describe('ActivationFunnelPage', () => {
  it('renders each step with counts, conversion and drop-off for an admin', async () => {
    signIn('ADMIN');
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { success: true, data: funnel } } as any);

    renderPage();

    expect(await screen.findByText(/Signup started/)).toBeTruthy();
    expect(screen.getByText(/Account created/)).toBeTruthy();
    expect(screen.getByText(/Escrow released \(activated\)/)).toBeTruthy();
    expect(screen.getByText('80% of previous')).toBeTruthy();
    expect(screen.getByText('−20 dropped')).toBeTruthy();
    // Units are shown, because the steps deliberately count different things.
    expect(screen.getAllByText('events').length).toBeGreaterThan(0);
    expect(apiClient.get).toHaveBeenCalledWith('/analytics/funnel', { params: { days: 30 } });
  });

  it('refuses to render the funnel for a non-admin', () => {
    signIn('CUSTOMER');
    const get = vi.spyOn(apiClient, 'get');

    renderPage();

    expect(screen.getByText('Access Denied')).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it('shows a clear error when the API refuses', async () => {
    signIn('ADMIN');
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('403'));

    renderPage();

    expect(await screen.findByText(/Could not load the funnel/)).toBeTruthy();
  });
});
