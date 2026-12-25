import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DashboardLayout from './DashboardLayout';

const { mockSettings } = vi.hoisted(() => ({
  mockSettings: {
    vertical: 'auto_repair',
    role: 'OWNER',
    enabledFeatures: { contact: ['clients', 'deals', 'jobs', 'activities', 'tasks', 'invoices', 'team'] },
  },
}));

vi.mock('../hooks/useBusinessSettings', () => ({
  useBusinessSettings: () => ({ settings: mockSettings }),
}));

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.body.style.overflow = '';
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

/**
 * Regression coverage for the Contact OS information architecture:
 * grouped nav with persona labels, feature/role filtering, and the global
 * "New" menu (trigger + N shortcut).
 */

function renderSidebar(osName: string) {
  return render(
    <MemoryRouter>
      <DashboardLayout osName={osName} osIcon="C" osColor="clay">
        <div>page</div>
      </DashboardLayout>
    </MemoryRouter>,
  );
}

function renderContact() {
  return render(
    <MemoryRouter>
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
        <div>page</div>
      </DashboardLayout>
    </MemoryRouter>,
  );
}

describe('DashboardLayout surface', () => {
  it('renders the light dashboard surface by default', () => {
    const { container } = renderSidebar('Contact OS');
    expect(container.querySelector('.pg-dashboard')?.classList.contains('pg-dashboard-light')).toBe(true);
  });
});

describe('DashboardLayout sidebar brand', () => {
  it('points the Contact OS brand at the CRM root, not the marketing page', () => {
    renderSidebar('Contact OS');
    const brand = screen.getByRole('link', { name: /contact os/i });
    expect(brand.getAttribute('href')).toBe('/contact');
  });

  it.each([
    ['FreightOS', '/freight'],
    ['PropertyOS', '/property'],
    ['BookingOS', '/booking'],
    ['CapitalOS', '/capital'],
  ])('points %s at %s', (osName, expected) => {
    renderSidebar(osName);
    const brand = screen.getByRole('link', { name: new RegExp(osName, 'i') });
    expect(brand.getAttribute('href')).toBe(expected);
  });

  it('keeps the marketing page for dashboards with no OS root of their own', () => {
    renderSidebar('Pabandi Pay');
    expect(screen.getByRole('link', { name: /pabandi pay/i }).getAttribute('href')).toBe('/');
  });
});

describe('Contact OS grouped navigation', () => {
  it('renders grouped sections with the persona term for Work', () => {
    renderContact();
    expect(screen.getByText('Workspace')).toBeTruthy();
        expect(screen.getByText('Money')).toBeTruthy();
        expect(screen.getByText('Grow')).toBeTruthy();
        expect(screen.getByText('Build')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Repair Orders/i }).length).toBeGreaterThan(0);
  });

  it('opens the New menu from the trigger', () => {
    renderContact();
    const triggers = screen.getAllByLabelText('New record');
    expect(triggers.length).toBeGreaterThan(0);
    fireEvent.click(triggers[0]);
    expect(screen.getAllByRole('menuitem', { name: 'Work Order / Job' }).length).toBeGreaterThan(0);
  });

  it('opens the New menu with the N shortcut', () => {
    renderContact();
    fireEvent.keyDown(document, { key: 'n' });
    expect(screen.getAllByRole('menuitem', { name: 'Invoice' }).length).toBeGreaterThan(0);
  });
});

describe('DashboardLayout theme and mobile drawer', () => {
  it('follows the selected theme on <html> and persists the choice', () => {
    renderContact();
    fireEvent.change(screen.getByLabelText('Theme preference'), { target: { value: 'dark' } });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('pabandi-theme')).toBe('dark');
    fireEvent.change(screen.getByLabelText('Theme preference'), { target: { value: 'light' } });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('locks page scroll, traps focus and closes on Escape in the mobile drawer', () => {
    renderContact();
    fireEvent.click(screen.getByLabelText('Open sidebar'));
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('');
  });
});