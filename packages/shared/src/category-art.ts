// What a place IS, drawn once per kind of place: the glyph used on the map pins and cards, and a small designed illustration that
// stands in for a photograph where no legitimately licensed photograph exists. These are drawings of a KIND of place, not of any
// real venue, and they never stand in for factual visual guidance: the profile says whether a picture is a photograph or a drawing.
import { raw } from './html.ts';
import type { SafeHtml } from './html.ts';
import type { LocationCategory } from './framework.ts';
import type { IconName } from './icons.ts';

export const CATEGORY_ICON: Record<LocationCategory, IconName> = {
  library: 'book-open', park_garden: 'trees', museum_gallery: 'landmark', cafe_restaurant: 'coffee', shopping: 'shopping-bag',
  community_centre: 'house', leisure: 'ticket', transport: 'train-front', other: 'map-pin',
};

/** Shapes only, in the brand palette through CSS custom properties; each is a calm composition on a 300 x 200 field. */
const SCENES: Record<LocationCategory, string> = {
  library: '<g class="a-line"><rect x="70" y="60" width="26" height="100" rx="3"/><rect x="100" y="48" width="26" height="112" rx="3"/><rect x="130" y="70" width="26" height="90" rx="3"/><path d="M164 160 L190 70 L214 76 L190 164Z"/></g><path class="a-fill" d="M40 160h220" />',
  park_garden: '<circle class="a-sun" cx="224" cy="52" r="16"/><g class="a-line"><path d="M96 160V104"/><circle cx="96" cy="86" r="26"/><path d="M168 160V112"/><circle cx="168" cy="96" r="20"/></g><path class="a-fill" d="M30 160h240"/><path class="a-line" d="M200 160c8-14 30-14 40 0"/>',
  museum_gallery: '<g class="a-line"><path d="M60 84 150 40l90 44z"/><path d="M76 92v62M112 92v62M150 92v62M188 92v62M224 92v62"/><path d="M60 158h180"/></g><path class="a-fill" d="M40 168h220"/>',
  cafe_restaurant: '<g class="a-line"><path d="M100 82h84v42a30 30 0 0 1-30 30h-24a30 30 0 0 1-30-30z"/><path d="M184 94h14a16 16 0 0 1 0 32h-14"/><path d="M120 54c-6 8 6 12 0 20M146 54c-6 8 6 12 0 20M172 54c-6 8 6 12 0 20"/></g><path class="a-fill" d="M70 168h160"/>',
  shopping: '<g class="a-line"><path d="M90 84h120l10 76H80z"/><path d="M120 84V70a30 30 0 0 1 60 0v14"/></g><circle class="a-sun" cx="62" cy="62" r="12"/><path class="a-fill" d="M40 168h220"/>',
  community_centre: '<g class="a-line"><path d="M70 100 150 44l80 56"/><path d="M88 92v68h124V92"/><path d="M134 160v-34h32v34"/></g><path class="a-fill" d="M40 168h220"/>',
  leisure: '<g class="a-line"><path d="M60 126c20-26 40-26 60 0s40 26 60 0 40-26 60 0"/><path d="M60 148c20-26 40-26 60 0s40 26 60 0 40-26 60 0"/></g><circle class="a-sun" cx="150" cy="64" r="18"/>',
  transport: '<g class="a-line"><rect x="86" y="62" width="128" height="76" rx="14"/><path d="M86 106h128"/><circle cx="116" cy="150" r="8"/><circle cx="184" cy="150" r="8"/></g><path class="a-fill" d="M40 170h220"/>',
  other: '<g class="a-line"><path d="M150 160c-26-36-44-54-44-78a44 44 0 0 1 88 0c0 24-18 42-44 78z"/><circle cx="150" cy="82" r="14"/></g><path class="a-fill" d="M70 170h160"/>',
};

export function categoryArt(category: LocationCategory): SafeHtml {
  return raw(`<svg class="art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A drawing of a kind of place, not a photograph of this venue"><rect width="300" height="200" class="a-bg"/><path class="a-hill" d="M0 132C50 104 96 118 146 128S250 112 300 124V200H0z"/><path class="a-hill2" d="M0 150C70 130 120 146 180 150S260 140 300 146V200H0z"/><path class="a-river" d="M0 180q37-9 75 0t75 0t75 0t75 0V200H0z"/><g transform="translate(150 106) scale(.74) translate(-150 -106)">${SCENES[category]}</g></svg>`);
}
