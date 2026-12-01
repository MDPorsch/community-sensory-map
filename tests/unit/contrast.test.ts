// Covers: spec 04 "Verify contrast >=4.5:1 text, >=3:1 large text and meaningful UI boundaries" - computed from the
// tokens actually present in styles.css for every theme (this is arithmetic, not a substitute for human review).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, '../../apps/public/assets/css/styles.css'), 'utf8');

/** Returns the text between the braces that follow `selector` (first occurrence at/after `from`). */
function block(selector: string, from = 0): { body: string; end: number } {
  const i = css.indexOf(selector, from);
  if (i < 0) throw new Error(`selector not found: ${selector}`);
  const open = css.indexOf('{', i);
  const close = css.indexOf('}', open);
  return { body: css.slice(open + 1, close), end: close };
}
function tokens(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)) out[m[1] as string] = (m[2] as string).toUpperCase();
  return out;
}
const mediaAfter = (query: string) => {
  const i = css.indexOf(query);
  return block(':root:not([data-theme])', i).body;
};

const THEMES: Record<string, Record<string, string>> = {
  'light (default)': tokens(block(':root {').body),
  'light (explicit)': tokens(block(':root[data-theme="light"]').body),
  'dark (explicit)': tokens(block(':root[data-theme="dark"]').body),
  'high contrast (explicit)': tokens(block(':root[data-theme="contrast"]').body),
  'dark (system)': tokens(mediaAfter('@media (prefers-color-scheme: dark)')),
  'high contrast (system)': tokens(mediaAfter('@media (prefers-contrast: more)')),
};

function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] as number) + 0.7152 * (ch[1] as number) + 0.0722 * (ch[2] as number);
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrast('#767676', '#FFFFFF')).toBeGreaterThan(4.5); // the classic AA-passing grey
    expect(contrast('#777777', '#FFFFFF')).toBeLessThan(4.6);
  });
});

describe.each(Object.entries(THEMES))('theme: %s', (_name, t) => {
  const need = (k: string) => {
    const v = t[k];
    if (!v) throw new Error(`token --${k} missing`);
    return v;
  };
  it('defines every token', () => {
    for (const k of ['page', 'surface', 'text', 'muted', 'accent', 'on-accent', 'border', 'subtle', 'focus', 'error']) need(k);
  });
  it.each([['text', 'page'], ['text', 'surface'], ['text', 'subtle'], ['muted', 'page'], ['muted', 'surface'], ['muted', 'subtle'], ['accent', 'page'], ['accent', 'surface'], ['accent', 'subtle'], ['error', 'page'], ['error', 'surface'], ['on-accent', 'accent']])(
    'text pair %s on %s is at least 4.5:1', (fg, bg) => {
      expect(contrast(need(fg), need(bg))).toBeGreaterThanOrEqual(4.5);
    });
  it.each([['border', 'page'], ['border', 'surface'], ['border', 'subtle'], ['focus', 'page'], ['focus', 'surface']])(
    'UI component pair %s on %s is at least 3:1', (fg, bg) => {
      expect(contrast(need(fg), need(bg))).toBeGreaterThanOrEqual(3);
    });
});

describe('rating scale', () => {
  it('has a segment outline that meets 3:1 against the surface in every theme (colour is never the only signal)', () => {
    for (const t of Object.values(THEMES)) expect(contrast(t['border'] as string, t['surface'] as string)).toBeGreaterThanOrEqual(3);
  });
});
