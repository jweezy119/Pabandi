import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8');
const css = () => read('src/styles/contrast-fixes.css');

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
});
