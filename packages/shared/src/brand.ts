// The product's name, tagline and mark, in one place so every page, the team area, the manifest and the tests agree.
// "Tyne & Sense" is a WORKING name (owner proposal, 3 Dec 2026): a quick conflict check found no product with the name, but
// "Sense" is also a well-known deafblind charity and a Gateshead charity, so a proper trademark search is needed before it
// is adopted for good (docs/BRAND.md). Changing the name later means changing this file and the strings in the favicon.
import { raw } from './html.ts';
import type { SafeHtml } from './html.ts';

export const BRAND_NAME = 'Tyne & Sense';
export const BRAND_TAGLINE = 'Explore the city, your way.';
export const BRAND_SHORT = 'Tyne & Sense';

/**
 * The mark: the arch of a bridge over the river, with the ripples of "sense" under it. Drawn on a 48-unit square that can be
 * used with or without its green tile. Colours come from CSS custom properties so it follows light, dark and high contrast.
 */
export function brandMark(size = 40): SafeHtml {
  return raw(
    `<svg class="mark" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">` +
      '<rect width="48" height="48" rx="11" class="mark-tile"/>' +
      '<path class="mark-arch" d="M8 31Q24 5 40 31" fill="none" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path class="mark-arch2" d="M15 31Q24 14 33 31" fill="none" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle class="mark-dot" cx="24" cy="29.5" r="2.6"/>' +
      '<path class="mark-river" d="M8 37.5q4-3.2 8 0t8 0t8 0t8 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>' +
      '</svg>',
  );
}
