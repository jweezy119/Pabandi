import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { apiClient } from '../services/api';
import SulhaCasePage from './SulhaCasePage';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/sulha/d1']}>
        <Routes>
          <Route path="/sulha/:id" element={<SulhaCasePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('SulhaCasePage', () => {
  it('renders the case, evidence, votes and resolution', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        dispute: {
          id: 'd1',
          sulhaState: 'RESOLVED',
          outcome: 'SPLIT',
          description: 'Work was not delivered',
          contextType: 'ESCROW',
          contextId: 'esc_1',
          reportedById: 'user_a',
          userId: 'user_b',
          evidenceUrls: ['https://evidence.example/1.png'],
          aiReview: { summary: 'partial delivery' },
          aiConfidence: 0.7,
          resolutionBps: 3000,
          resolutionHash: 'sha256:abc',
          sulhaVotes: [
            {
              id: 'v1',
              arbiterId: 'arbiter_1',
              businessBps: 3000,
              reason: 'partial',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      },
    } as any);

    renderPage();

    expect(await screen.findByText('Work was not delivered')).toBeTruthy();
    expect(screen.getByText('Resolved')).toBeTruthy();
    expect(screen.getByText('arbiter_1')).toBeTruthy();
    expect(screen.getByText('https://evidence.example/1.png')).toBeTruthy();
    // The split appears in the header summary and in the vote row.
    expect(screen.getAllByText(/merchant 30%/).length).toBeGreaterThan(0);
    // The appeal card and its button both mention Appeal.
    expect(screen.getAllByText(/Appeal/).length).toBeGreaterThan(0);
  });

  it('shows a load failure', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText(/Could not load this case/)).toBeTruthy();
  });
});
