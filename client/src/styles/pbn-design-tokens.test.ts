import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles/pbn-tokens.css', 'utf8');

describe('Pabandi 8pt design tokens', () => {
  it('defines the 4/8/16/24/32/48/64 rhythm', () => {
    for (const token of ['--pbn-space-1: 4px', '--pbn-space-2: 8px', '--pbn-space-4: 16px', '--pbn-space-5: 24px', '--pbn-space-6: 32px', '--pbn-space-7: 48px', '--pbn-space-8: 64px']) {
      expect(css).toContain(token);
    }
  });

  it('defines the Space Grotesk / Space Mono type scale', () => {
    expect(css).toContain("--pbn-font-ui: 'Space Grotesk'");
    expect(css).toContain("--pbn-font-mono: 'Space Mono'");
    expect(css).toContain('--pbn-text-display: clamp(40px, 6vw, 56px)');
    expect(css).toContain('--pbn-text-h2: clamp(28px, 3vw, 32px)');
    expect(css).toContain('--pbn-text-h3: clamp(20px, 2vw, 22px)');
    expect(css).toContain('--pbn-text-body: 16px / 24px');
    expect(css).toContain('--pbn-text-caption: 12px / 18px');
  });

  it('defines the layered glass and ambient tokens', () => {
    expect(css).toContain('--pbn-glass-blur-base: blur(20px) saturate(140%)');
    expect(css).toContain('--pbn-glass-blur-elevated: blur(28px) saturate(140%)');
    expect(css).toContain('--pbn-ambient-teal: rgba(79, 209, 197, 0.16)');
    expect(css).toContain('--pbn-focus-glow: 0 0 0 3px rgba(79, 209, 197, 0.35)');
    expect(css).toContain('--pbn-touch-target: 48px');
  });
});