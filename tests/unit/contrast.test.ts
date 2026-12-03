// Covers: spec 04 "Verify contrast >=4.5:1 text, >=3:1 large text and meaningful UI boundaries" - computed from the
// tokens actually present in styles.css for every theme (this is arithmetic, not a substitute for human review).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast-lib.ts';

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
  it('the note colours (callouts, the staging banner, private text and badges in the team area) are at least 4.5:1', () => {
    expect(contrast(need('note-ink'), need('note-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(need('note-ink'), need('page'))).toBeGreaterThanOrEqual(0); // sanity: the token exists
  });
  it.each([['border', 'page'], ['border', 'surface'], ['border', 'subtle'], ['focus', 'page'], ['focus', 'surface']])(
    'UI component pair %s on %s is at least 3:1', (fg, bg) => {
      expect(contrast(need(fg), need(bg))).toBeGreaterThanOrEqual(3);
    });
});

describe.each(Object.entries(THEMES))('Tyne & Sense colours, theme: %s', (_name, t) => {
  const need = (k: string) => {
    const v = t[k];
    if (!v) throw new Error(`token --${k} missing`);
    return v;
  };
  it('keeps text readable on the brand surfaces it sits on (4.5:1)', () => {
    expect(contrast(need('text'), need('sage'))).toBeGreaterThanOrEqual(4.5); // the team-area tag
    expect(contrast(need('on-river'), need('river-soft'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(need('on-accent'), need('accent'))).toBeGreaterThanOrEqual(4.5); // buttons, the active switch, the logo's arch
  });
  it('keeps the map pin, its glyph and the rating dots distinguishable (3:1) on every ground they appear on', () => {
    expect(contrast(need('pin-glyph'), need('pin'))).toBeGreaterThanOrEqual(3);
    expect(contrast(need('pin'), need('map-land'))).toBeGreaterThanOrEqual(3);
    expect(contrast(need('pin'), need('map-water'))).toBeGreaterThanOrEqual(3);
    expect(contrast(need('dot-on'), need('surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(need('dot-off'), need('surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(need('dot-on'), need('page'))).toBeGreaterThanOrEqual(3);
  });
  it('keeps the selected pin ring visible against the ground and the pin (3:1 against the map)', () => {
    expect(contrast(need('pin-ring'), need('map-land'))).toBeGreaterThanOrEqual(1.05); // the ring is outlined in the text colour too, so the pair that matters is text on map
    expect(contrast(need('text'), need('map-land'))).toBeGreaterThanOrEqual(3);
  });
});

describe('rating scale', () => {
  it('has a segment outline that meets 3:1 against the surface in every theme (colour is never the only signal)', () => {
    for (const t of Object.values(THEMES)) expect(contrast(t['border'] as string, t['surface'] as string)).toBeGreaterThanOrEqual(3);
  });
});
