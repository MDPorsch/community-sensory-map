// Guards the failure mode that shipped a button reading "undefinedMenu": every icon must render real SVG markup,
// every icon the framework names must exist, and an unknown icon must throw instead of printing "undefined".
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '../../packages/shared/src/framework.ts';
import { ICON_NAMES, icon, isIconName } from '../../packages/shared/src/icons.ts';

describe('icons', () => {
  it.each([...ICON_NAMES])('%s renders an inline, decorative SVG', (name) => {
    const svg = icon(name, 20).toString();
    expect(svg).toMatch(/^<svg class="icon"[^>]*aria-hidden="true"[^>]*focusable="false">/);
    expect(svg).toContain('width="20"');
    expect(svg).not.toContain('undefined');
    expect(svg).toMatch(/<(path|circle|rect|line|polyline|polygon|ellipse) /);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).not.toMatch(/<script|\son[a-z]+=/i);
  });
  it('ships every icon the framework names for its categories', () => {
    for (const c of CATEGORIES) expect(isIconName(c.icon), `framework icon ${c.icon}`).toBe(true);
  });
  it('ships the icons the templates use', () => {
    for (const n of ['map-pin', 'menu', 'check']) expect(isIconName(n)).toBe(true);
  });
  it('throws for an unknown icon rather than rendering "undefined"', () => {
    expect(() => icon('nope' as never)).toThrow(/unknown icon/);
  });
});
