import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import LiquidDistortion from './LiquidDistortion';

describe('LiquidDistortion', () => {
  it('renders a decorative, non-interactive svg with a displacement filter', () => {
    const { container } = render(<LiquidDistortion className="hero" />);
    const wrapper = screen.getByTestId('liquid-distortion');

    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper.className).toContain('pg-liquid');
    expect(wrapper.className).toContain('hero');
    expect(container.querySelector('filter')).not.toBeNull();
    expect(container.querySelector('feTurbulence')).not.toBeNull();
    expect(container.querySelector('feDisplacementMap')).not.toBeNull();
    expect(container.querySelectorAll('circle').length).toBeGreaterThan(0);
  });

  it('gives every instance in one tree unique filter ids', () => {
    const { container } = render(
      <>
        <LiquidDistortion />
        <LiquidDistortion />
      </>,
    );
    const ids = [...container.querySelectorAll('filter')].map((node) => node.getAttribute('id'));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
