import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { MemoryRouter } from 'react-router-dom';
import CommandCenter from './CommandCenter';

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body } as Response);

const tasks = [
  { id: 't1', title: 'Follow up on quote', status: 'TODO', dueDate: new Date(Date.now() - 86400000).toISOString(), clientId: 'c1' },
];
const deals = [
  { id: 'd1', title: 'Kitchen estimate', status: 'open', nextStepDate: new Date(Date.now() - 86400000).toISOString() },
];
const activities = [{ id: 'a1', title: 'Call about estimate', createdAt: new Date().toISOString(), clientId: 'c1' }];
const jobs = [{ id: 'j1', title: 'Repair order', status: 'attended', clientName: 'Jane' }];

function renderCenter() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CommandCenter />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CommandCenter', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/tasks')) return json(tasks);
        if (url.includes('/deals')) return json(deals);
        if (url.includes('/activities')) return json(activities);
        if (url.includes('/jobs')) return json(jobs);
        return json([]);
      }),
    );
  });

  it('surfaces due tasks, next-step deals, recent activity and unbilled work with links', async () => {
    renderCenter();
    expect(await screen.findByText(/Needs attention now/)).toBeTruthy();
    expect(await screen.findByText(/Due \/ overdue tasks \(1\)/)).toBeTruthy();
    expect(await screen.findByText(/Deals needing a next step \(1\)/)).toBeTruthy();
    expect(await screen.findByText(/Completed work not invoiced \(1\)/)).toBeTruthy();

    const taskLink = await screen.findByRole('link', { name: /Follow up on quote/ });
    expect(taskLink.getAttribute('href')).toBe('/contact/clients/c1');

    const dealLink = screen.getByRole('link', { name: /Kitchen estimate/ });
    expect(dealLink.getAttribute('href')).toBe('/contact/deals/d1');

    expect(screen.getByRole('link', { name: /Open tasks/ }).getAttribute('href')).toBe('/contact/tasks');
    expect(screen.getByRole('link', { name: /All activity/ }).getAttribute('href')).toBe('/contact/activities');
  });
});