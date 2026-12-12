import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { apiClient } from '../services/api';
import ArbiterPanelPage from './ArbiterPanelPage';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/arbiters']}>
        <ArbiterPanelPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('ArbiterPanelPage', () => {
  it('renders the open queue and the arbiter roster', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/disputes/queue') {
        return {
          data: {
            queue: [
              {
                id: 'd1',
                description: 'Escrow milestone not delivered',
                sulhaState: 'REVIEW',
                contextType: 'ESCROW',
              },
            ],
          },
        } as any;
      }
      if (url === '/disputes/arbiters') {
        return {
          data: {
            arbiters: [
              {
                id: 'a1',
                userId: 'user_1',
                active: true,
                expertise: ['escrow'],
                user: { email: 'arbiter@example.com' },
              },
            ],
          },
        } as any;
      }
      throw new Error(`unexpected url ${url}`);
    });

    renderPage();

    expect(await screen.findByText('Escrow milestone not delivered')).toBeTruthy();
    expect(await screen.findByText(/arbiter@example.com/)).toBeTruthy();
    expect(screen.getByText(/Open queue \(1\)/)).toBeTruthy();
    expect(screen.getByText(/Arbiters \(1\)/)).toBeTruthy();
    expect(screen.getByText('active')).toBeTruthy();
  });

  it('shows empty states', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/disputes/queue') return { data: { queue: [] } } as any;
      if (url === '/disputes/arbiters') return { data: { arbiters: [] } } as any;
      throw new Error(`unexpected url ${url}`);
    });

    renderPage();
    expect(await screen.findByText('No open cases.')).toBeTruthy();
    expect(await screen.findByText('Nobody onboarded yet.')).toBeTruthy();
  });
});
