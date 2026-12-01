// Covers: PD-04 (design tokens v2 meet WCAG 2.2 AA contrast in every theme: 4.5:1 text, 3:1 meaningful UI boundaries and
// graphics). Computed from the tokens actually present in docs/design/v2/design.css. This is arithmetic on the PROTOTYPE
// palette; it is not a substitute for human review, and the production CSS will be re-tested when the design is adopted.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast-lib.ts';

const css = readFileSync(resolve(import.meta.dirname, '../../docs/design/v2/design.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const i = css.indexOf(selector);
  if (i < 0) throw new Error(`selector not found: ${selector}`);
  const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)) out[m[1] as string] = (m[2] as string).toUpperCase();
  return out;
}

const THEMES: Record<string, Record<string, string>> = {
  light: block(':root {'),
  dark: block(':root[data-theme="dark"]'),
  'high contrast': block(':root[data-theme="contrast"]'),
};

/** [foreground, background, minimum, what it is] */
const TEXT: [string, string, number, string][] = [
  ['ink', 'page', 4.5, 'body text on the page'],
  ['ink', 'paper', 4.5, 'text on cards and inputs'],
  ['ink', 'sage-100', 4.5, 'text on callouts and the switch track'],
  ['ink', 'sage-200', 4.5, 'selected chips and tags'],
  ['ink-soft', 'page', 4.5, 'secondary text on the page'],
  ['ink-soft', 'paper', 4.5, 'secondary text on cards (basis line, place type)'],
  ['ink-soft', 'sage-100', 4.5, 'secondary text on callouts (photo caption)'],
  ['accent', 'page', 4.5, 'links and brand on the page'],
  ['accent', 'paper', 4.5, 'links on cards'],
  ['accent-deep', 'sage-100', 4.5, 'icons in discs'],
  ['on-accent', 'accent', 4.5, 'primary button and active switch label'],
  ['note-ink', 'note-bg', 4.5, 'notices (closed place)'],
];
const GRAPHICS: [string, string, number, string][] = [
  ['line', 'page', 3, 'control boundary on the page'],
  ['line', 'paper', 3, 'control boundary on a panel'],
  ['focus', 'page', 3, 'focus ring on the page'],
  ['focus', 'paper', 3, 'focus ring on a card'],
  ['focus', 'sage-100', 3, 'focus ring on a callout'],
  ['accent', 'sage-100', 3, 'active switch segment against its track'],
  ['accent', 'sage-200', 3, 'selected chip border'],
  ['accent', 'map-land', 3, 'map pin on land'],
  ['accent', 'map-park', 3, 'map pin on a park'],
  ['accent', 'map-water', 3, 'map pin on water'],
];

describe.each(Object.entries(THEMES))('design tokens v2: %s', (_name, t) => {
  const val = (k: string): string => {
    const v = t[k] ?? THEMES['light']?.[k];
    if (!v) throw new Error(`token --${k} missing`);
    return v;
  };
  it.each(TEXT)('text %s on %s needs %f:1 (%s)', (fg, bg, min) => {
    expect(contrast(val(fg), val(bg))).toBeGreaterThanOrEqual(min);
  });
  it.each(GRAPHICS)('graphic %s against %s needs %f:1 (%s)', (fg, bg, min) => {
    expect(contrast(val(fg), val(bg))).toBeGreaterThanOrEqual(min);
  });
});

describe('design tokens v2: the palette matches the direction', () => {
  it('is warm ivory with sage and muted forest green', () => {
    const l = THEMES['light'] as Record<string, string>;
    expect(l['page']).toBe('#FBF7EE'); // warm ivory
    expect(l['accent']).toBe('#2F5D48'); // muted forest green
    const [r, g, b] = [1, 3, 5].map((i) => parseInt((l['sage-100'] as string).slice(i, i + 2), 16)) as [number, number, number];
    expect(g).toBeGreaterThan(r); // sage leans green
    expect(g).toBeGreaterThan(b);
  });
  it('keeps decorative hairlines out of the contrast claims (they never carry meaning alone)', () => {
    expect(css).toMatch(/--hair:[^;]*;\s*\/\* decorative separators only \*\//);
  });
});
