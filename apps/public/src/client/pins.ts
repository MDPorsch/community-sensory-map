// The map pin: a teardrop in the brand colour with the glyph of the kind of place inside it. The state is never colour alone:
// the selected pin is larger, outlined and has a ring behind it; a group is a round numbered marker, not a pin. Built with DOM
// calls, never from strings that carry data: the only markup parsed here is our own icon drawing, looked up by a known category.
import { CATEGORY_ICON } from '../../../../packages/shared/src/category-art.ts';
import { iconInner } from '../../../../packages/shared/src/icons.ts';
import type { IconName } from '../../../../packages/shared/src/icons.ts';
import type { LocationCategory } from '../../../../packages/shared/src/framework.ts';

const NS = 'http://www.w3.org/2000/svg';
const svg = (name: string, attrs: Record<string, string>): SVGElement => {
  const el = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export function pinElement(category: string): HTMLElement {
  const known = (Object.keys(CATEGORY_ICON) as LocationCategory[]).find((k) => k === category);
  const name: IconName = known ? CATEGORY_ICON[known] : 'map-pin';
  const wrap = document.createElement('span');
  wrap.className = 'pin-dot';
  const root = svg('svg', { viewBox: '-20 -44 40 48', 'aria-hidden': 'true', focusable: 'false' });
  root.append(
    svg('path', { class: 'pin-ring', d: 'M0 2c-7-9-19-17-19-30a19 19 0 0 1 38 0c0 13-12 21-19 30z' }),
    svg('path', { class: 'pin-body', d: 'M0 0c-6-8-17-15-17-27a17 17 0 0 1 34 0c0 12-11 19-17 27z' }),
  );
  const glyph = svg('g', { class: 'pin-glyph', transform: 'translate(-9 -36) scale(.75)' });
  const parsed = new DOMParser().parseFromString(`<svg xmlns="${NS}">${iconInner(name)}</svg>`, 'image/svg+xml');
  for (const node of Array.from(parsed.documentElement.childNodes)) glyph.append(document.importNode(node, true));
  root.append(glyph);
  wrap.append(root);
  return wrap;
}

export function clusterElement(count: number): HTMLElement {
  const dot = document.createElement('span');
  dot.className = 'cluster-dot';
  dot.textContent = String(count);
  return dot;
}
