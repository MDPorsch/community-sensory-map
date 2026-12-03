import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon, isIconName } from '../../../../packages/shared/src/icons.ts';
import type { CategoryDefinition, Rating } from '../../../../packages/shared/src/framework.ts';

/** Five outlined segments with the observed range filled. Decorative: the same facts are always in text. */
export function scale(min: Rating | null, max: Rating | null): SafeHtml {
  const segs = [1, 2, 3, 4, 5].map((r) => {
    const on = min !== null && max !== null && r >= min && r <= max;
    return html`<i class="${on ? `on-${r}` : ''}"></i>`;
  });
  return html`<span class="scale" aria-hidden="true">${segs}</span>`;
}

/**
 * The five dots: five fixed positions, filled where a level was recorded. It is a picture of WHICH levels were seen, never of an
 * average: several filled dots mean the visits differed, and the words beside it say how. Decorative; the words carry the meaning.
 */
export function dots(mask: number): SafeHtml {
  return html`<span class="dots" data-role="dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((r) => ((mask & (1 << (r - 1))) !== 0 ? html`<i class="on"></i>` : html`<i></i>`))}</span>`;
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

/** A choice chip: a real radio or checkbox that looks like a pill. The checked state shows a tick and bold text. */
export function chip(name: string, value: string, label: string, type: 'checkbox' | 'radio' = 'checkbox', checked = false): SafeHtml {
  return html`<label class="chip"><input type="${type}" name="${name}" value="${value}"${checked ? ' checked' : ''}><span>${icon('check', 16, 'tick')}${label}</span></label>`;
}

/** The round icon disc used for characteristics. */
export function disc(name: Parameters<typeof icon>[0], size = 20): SafeHtml {
  return html`<span class="ico">${icon(name, size)}</span>`;
}

export const chevron = (): SafeHtml => html`<span class="chev">${icon('chevron-down', 20)}</span>`;
