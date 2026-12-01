// Search and filter controls (spec 04 "Explore"). Rendered by the server but only shown when JavaScript runs
// (class js-only): filtering is a progressive enhancement over the complete server-rendered list.
import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import {
  CATEGORIES, FACILITY_IDS, FACILITY_LABELS, LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS, QUICK_CATEGORY_IDS, RATING_VALUES, TIME_BANDS, TIME_BAND_LABELS,
} from '../../../../packages/shared/src/framework.ts';
import type { CategoryDefinition } from '../../../../packages/shared/src/framework.ts';
import { ratingWord } from '../../../../packages/shared/src/present.ts';

const choice = (name: string, value: string, label: string, type: 'checkbox' | 'radio' = 'checkbox', checked = false): SafeHtml =>
  html`<label class="choice"><input type="${type}" name="${name}" value="${value}"${checked ? ' checked' : ''}><span>${label}</span></label>`;

function ratingFieldset(def: CategoryDefinition): SafeHtml {
  return html`<fieldset>
    <legend>${def.label}</legend>
    <div class="choices">${RATING_VALUES.map((r) => choice(`r-${def.id}`, String(r), `${r}: ${ratingWord(def, r)}`))}</div>
  </fieldset>`;
}

export function filtersForm(): SafeHtml {
  const quick = CATEGORIES.filter((c) => (QUICK_CATEGORY_IDS as readonly string[]).includes(c.id));
  const more = CATEGORIES.filter((c) => !(QUICK_CATEGORY_IDS as readonly string[]).includes(c.id));
  return html`<form id="filters" class="filters js-only" aria-label="Search and filter places" novalidate>
  <div class="toolbar">
    <div>
      <label for="q">Search by name, area or place type</label>
      <input type="search" id="q" name="q" autocomplete="off" spellcheck="false">
    </div>
    <div>
      <label for="sort">Sort</label>
      <select id="sort" name="sort"><option value="az">A to Z</option><option value="za">Z to A</option></select>
    </div>
  </div>
  <p class="small muted">Choose the values that suit you. Everyone's preferences are different, so you can pick high or low values. Places are never ranked.</p>
  <h2 class="filters-title">Sensory preferences</h2>
  <div class="filter-grid">${quick.map(ratingFieldset)}</div>
  <details class="more-filters">
    <summary>More sensory filters</summary>
    <div class="filter-grid">${more.map(ratingFieldset)}</div>
    <div class="filter-grid">
      <fieldset><legend>Place type</legend><div class="choices">${LOCATION_CATEGORIES.map((c) => choice('type', c, LOCATION_CATEGORY_LABELS[c]))}</div></fieldset>
      <fieldset><legend>Time of day (from recorded visits)</legend><div class="choices">${choice('time', '', 'Any time', 'radio', true)}${TIME_BANDS.filter((b) => b !== 'unknown').map((b) => choice('time', b, TIME_BAND_LABELS[b], 'radio'))}</div></fieldset>
      <fieldset><legend>Which information to use</legend><div class="choices">${choice('source', 'auto', 'Automatic (official where available)', 'radio', true)}${choice('source', 'official', 'Official assessments only', 'radio')}${choice('source', 'community', 'Community contributions only', 'radio')}</div></fieldset>
      <fieldset><legend>Facilities confirmed as present</legend><div class="choices">${FACILITY_IDS.map((f) => choice(`f-${f}`, 'present', FACILITY_LABELS[f]))}</div></fieldset>
    </div>
  </details>
  <p><button type="button" class="btn secondary" id="clear-filters">Clear filters</button></p>
</form>
<p id="filter-error" class="notice" role="status" hidden></p>`;
}
