import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon, isIconName } from '../../../../packages/shared/src/icons.ts';
import type { CategoryDefinition } from '../../../../packages/shared/src/framework.ts';
import type { Rating } from '../../../../packages/shared/src/framework.ts';

/** Five outlined segments with the observed range filled. Decorative: the same facts are always in text. */
export function scale(min: Rating | null, max: Rating | null): SafeHtml {
  const segs = [1, 2, 3, 4, 5].map((r) => {
    const on = min !== null && max !== null && r >= min && r <= max;
    return html`<i class="${on ? `on-${r}` : ''}"></i>`;
  });
  return html`<span class="scale" aria-hidden="true">${segs}</span>`;
}

export function badge(text: string, withCheck = false): SafeHtml {
  return html`<span class="badge">${withCheck ? icon('check', 16) : ''}${text}</span>`;
}

export function notice(title: string, body: string): SafeHtml {
  return html`<div class="notice"><strong>${title}</strong>${body}</div>`;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function breadcrumb(items: readonly Crumb[]): SafeHtml {
  return html`<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items.map((c, i) =>
    c.href && i < items.length - 1 ? html`<li><a href="${c.href}">${c.label}</a></li>` : html`<li><span aria-current="page">${c.label}</span></li>`,
  )}</ol></nav>`;
}

/** Decorative category icon; renders nothing (never "undefined") if the framework names an icon we do not ship. */
export function categoryIcon(def: CategoryDefinition, size = 24): SafeHtml {
  return isIconName(def.icon) ? icon(def.icon, size) : html``;
}
