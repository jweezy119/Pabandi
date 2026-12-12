import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8');
const css = () => read('src/styles/contrast-fixes.css');

/** WCAG 2 relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4]
    .map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function tokenIn(sheet: string, name: string): string | undefined {
  return sheet.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
}

describe('readable text on every colour', () => {
  it('defines a contrasting ink for both palettes', () => {
    const sheet = css();
    expect(sheet).toContain('--pab-ink-on-accent: #241a14');
    expect(sheet).toContain('html[data-theme="dark"]');
    expect(sheet).toContain('--pab-ink-on-accent: #070912');
    expect(sheet).toContain('--pab-ink-on-terracotta: #ffffff');
  });

  it('covers every solid accent fill without touching translucent tints', () => {
    const sheet = css();
    for (const fill of [
      'bg-[var(--clay)]', 'bg-[var(--terracotta)]', 'bg-[var(--sage)]',
      'bg-[var(--muted-ochre)]', 'bg-[var(--dusty-rose)]',
      'bg-amber-500', 'bg-emerald-500',
    ]) {
      expect(sheet, `${fill} must set an ink`).toContain(`[class~="${fill}"]`);
    }
    expect(sheet).toMatch(/\[class~="bg-\[var\(--clay\)\]"\]/);
    // Whole-token matching means /20 tints keep their own text colour.
    expect(sheet).not.toMatch(/\[class~="bg-\[var\(--clay\)\]\/20"\]/);
  });

  it('matches solid fills only, never their translucent variants', () => {
    document.body.innerHTML =
      '<span id="solid" class="px-2 bg-[var(--clay)]"></span>' +
      '<span id="tint" class="bg-[var(--clay)]/20 text-emerald-800"></span>';
    const matched = document.querySelectorAll('[class~="bg-[var(--clay)]"]');
    expect(matched).toHaveLength(1);
    expect(matched[0].id).toBe('solid');
  });

  it('makes the OS shell follow the light theme', () => {
    const sheet = css();
    expect(sheet).toContain('html[data-theme="light"] .pg-dashboard');
    expect(sheet).toMatch(/--warm-ink: #2a2520/);
  });

  it('honours reduced motion for scroll and drawer transitions', () => {
    const sheet = css();
    expect(sheet).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(sheet).toMatch(/html, body, \.mobile-scroll[^{]*\{ scroll-behavior: auto !important; \}/);
    expect(sheet).toMatch(/\.pg-mobile-drawer \{[\s\S]*?animation: pg-drawer-in/);
  });

  it('routes shared components through semantic ink tokens', () => {
    const button = read('src/components/primitives/Button.tsx');
    expect(button).toMatch(/color: 'var\(--pab-on-accent\)'/);
    expect(button).not.toMatch(/color: 'white'/);

    const chip = read('src/components/primitives/StatusChip.tsx');
    expect(chip).toMatch(/var\(--pab-tone-danger\)/);
    expect(chip).toMatch(/color-mix\(in srgb, currentColor/);
    expect(chip).not.toMatch(/rgba\(\$\{/);

    const design = read('src/design-system/index.tsx');
    expect(design).toMatch(/background: 'var\(--pab-bg\)'/);
    expect(design).not.toMatch(/primary: 'bg-gradient-to-r from-\[var\(--clay\)\] to-\[var\(--terracotta\)\] text-white'/);
  });

  it('never concatenates hex opacity onto a CSS-variable token', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = resolve(dir, entry.name);
        return entry.isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
      });
    const offenders = walk(resolve(__dirname, '..'))
      .map((file) => ({ file, text: readFileSync(file, 'utf8') }))
      .filter(({ text }) =>
        /tokens\.color\.\w+\s*\+\s*['"]/.test(text) ||
        /\$\{tokens\.color\.\w+\}[0-9a-f]{2}/i.test(text),
      )
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it('removes the dead 1.8s mode-transition freeze', () => {
    const hook = read('src/hooks/useModeTransition.ts');
    expect(hook).not.toMatch(/setTimeout\(r, 600\)/);
    expect(hook).not.toMatch(/setTimeout\(r, 1200\)/);
  });

  it('accent text tones meet WCAG AA on every light surface', () => {
    const sheet = css();
    const warm = read('src/styles/warm-clay.css');
    const surfaces = ['cream', 'warm-sand']
      .map((name) => tokenIn(warm, name))
      .filter((value): value is string => Boolean(value));
    expect(surfaces).toHaveLength(2);

    // The accent FILL tokens are the ones that fail as text. Asserting they
    // fail keeps this test honest: if they ever become readable, the darker
    // tones are no longer needed and this should be revisited.
    expect(contrast(tokenIn(warm, 'clay')!, surfaces[0])).toBeLessThan(4.5);

    for (const name of [
      'pab-text-clay',
      'pab-text-terracotta',
      'pab-text-sage',
      'pab-text-ochre',
      'pab-text-rose',
      'pab-text-sky',
    ]) {
      const foreground = tokenIn(sheet, name);
      expect(foreground, `${name} must be defined`).toBeDefined();
      for (const background of surfaces) {
        expect(
          contrast(foreground!, background),
          `${name} (${foreground}) on ${background} (${background})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
