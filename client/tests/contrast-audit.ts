/**
 * WCAG 2.x contrast for every visible text node on a page.
 *
 * The app's palette is deliberate, but it is applied in hundreds of files, so
 * a single hard-coded colour can drift back in. This walks the real DOM,
 * resolves each text node's colour against its effective background (walking
 * up until it finds an opaque one), and fails below AA: 4.5:1 for normal
 * text, 3:1 for large text. Gradients are not modelled, so a page whose text
 * sits on a gradient must be checked by eye; this catches the common cases
 * (slate on dark, emerald on cream, muted text on tinted surfaces).
 */

export type ContrastFailure = {
  text: string;
  color: string;
  background: string;
  ratio: number;
  size: number;
  selector: string;
};

export type ContrastResult = {
  failures: ContrastFailure[];
  checked: number;
  unverified: number;
  textNodes: number;
};

export function auditContrast(): ContrastResult {
  type Failure = ContrastFailure;

  const parseColor = (value: string) => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[, /]/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };

  const luminance = (color: { r: number; g: number; b: number }) => {
    const channel = (value: number) => {
      const v = value / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  };

  const contrast = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
    const l1 = luminance(a);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  const effectiveBackground = (element: Element): { r: number; g: number; b: number } | null => {
    let node: Element | null = element;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      // A gradient/image background means the flat-colour model cannot know
      // the real backdrop. Skip these rather than guess white.
      if (style.backgroundImage && style.backgroundImage !== 'none') return null;
      const color = parseColor(style.backgroundColor);
      if (color && color.a >= 0.999) return color;
      node = node.parentElement;
    }
    return { r: 255, g: 255, b: 255 };
  };

  const failures: Failure[] = [];
  const cssPath = (element: Element): string => {
    const parts: string[] = [];
    let node: Element | null = element;
    while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += `#${node.id}`;
        parts.unshift(part);
        break;
      }
      const classes = [...node.classList]
        .filter((name) => /^[a-zA-Z0-9_-]+$/.test(name))
        .slice(0, 2)
        .join('.');
      if (classes) part += `.${classes}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  let checked = 0;
  let unverified = 0;
  let textNodes = 0;

  while ((node = walker.nextNode())) {
    const text = node.textContent?.trim() ?? '';
    if (!text) continue;
    textNodes += 1;
    const element = node.parentElement;
    if (!element) continue;

    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;

    const color = parseColor(style.color);
    if (!color) continue;
    const background = effectiveBackground(element);
    if (!background) {
      unverified += 1;
      continue;
    }
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const ratio = contrast(color, background);
    const minimum = large ? 3 : 4.5;

    checked += 1;
    if (ratio < minimum) {
      failures.push({
        text: text.slice(0, 80),
        color: style.color,
        background: `rgb(${background.r}, ${background.g}, ${background.b})`,
        ratio: Number(ratio.toFixed(2)),
        size,
        selector: cssPath(element),
      });
    }
  }

  return { failures, checked, unverified, textNodes };
}

export async function auditPage(page: import('@playwright/test').Page): Promise<ContrastResult> {
  return page.evaluate(auditContrast);
}

/** Scroll through the page so lazy-mounted sections exist before auditing. */
export async function exercisePage(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = Math.max(320, Math.floor(window.innerHeight * 0.8));
    const height = document.body.scrollHeight;
    for (let y = 0; y < height; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    window.scrollTo(0, 0);
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}