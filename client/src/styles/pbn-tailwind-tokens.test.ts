import config from '../../tailwind.config.js';
import { describe, expect, it } from 'vitest';

describe('Pabandi Tailwind design tokens', () => {
  it('exposes the 4/8/16/24/32/48/64 8pt scale', () => {
    const spacing = config.theme.extend.spacing as Record<string, string>;
    expect(spacing['pbn-space-1']).toBe('4px');
    expect(spacing['pbn-space-2']).toBe('8px');
    expect(spacing['pbn-space-3']).toBe('16px');
    expect(spacing['pbn-space-4']).toBe('24px');
    expect(spacing['pbn-space-5']).toBe('32px');
    expect(spacing['pbn-space-6']).toBe('48px');
    expect(spacing['pbn-space-7']).toBe('64px');
  });

  it('exposes Space Grotesk / Space Mono and the type scale', () => {
    const fonts = config.theme.extend.fontFamily as Record<string, string[]>;
    expect(fonts['pbn-headline'][0]).toBe('Space Grotesk');
    expect(fonts['pbn-mono'][0]).toBe('Space Mono');

    const type = config.theme.extend.fontSize as Record<string, [string, Record<string, string>]>;
    expect(type.display[0]).toContain('clamp(40px, 6vw, 56px)');
    expect(type.h2[0]).toContain('clamp(28px, 3vw, 32px)');
    expect(type.h3[0]).toContain('clamp(20px, 2vw, 22px)');
    expect(type.body[0]).toBe('16px');
    expect(type.meta[0]).toBe('14px');
    expect(type.caption[0]).toBe('12px');
  });
});