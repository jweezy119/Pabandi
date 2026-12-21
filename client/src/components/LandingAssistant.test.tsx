import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LandingAssistant } from './LandingAssistant';

function renderAssistant() {
  return render(
    <MemoryRouter>
      <LandingAssistant />
    </MemoryRouter>,
  );
}

describe('LandingAssistant', () => {
  it('starts closed and opens with a click', () => {
    renderAssistant();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /ask pabandi/i }));
    expect(screen.getByRole('dialog', { name: /pabandi assistant/i })).toBeTruthy();
  });

  it('answers a question about escrow and surfaces links', () => {
    renderAssistant();
    fireEvent.click(screen.getByRole('button', { name: /ask pabandi/i }));

    const input = screen.getByLabelText(/ask a question about pabandi/i);
    fireEvent.change(input, { target: { value: 'how does escrow work' } });
    fireEvent.submit(input.closest('form')!);

    expect(screen.getByText(/funds stay escrowed/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /the guarantee/i }).getAttribute('href')).toBe('/guarantee');
  });

  it('falls back to a contact prompt for unknown questions', () => {
    renderAssistant();
    fireEvent.click(screen.getByRole('button', { name: /ask pabandi/i }));

    const input = screen.getByLabelText(/ask a question about pabandi/i);
    fireEvent.change(input, { target: { value: 'what is the weather' } });
    fireEvent.submit(input.closest('form')!);

    expect(screen.getByText(/outside what i can answer/i)).toBeTruthy();
  });

  it('closes on escape and returns to the trigger', () => {
    renderAssistant();
    fireEvent.click(screen.getByRole('button', { name: /ask pabandi/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: /ask pabandi/i })).toBeTruthy();
  });
});
