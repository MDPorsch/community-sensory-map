import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { LOCATION_CATEGORY_LABELS } from '../../../../packages/shared/src/framework.ts';
import { cardEvidenceView, DEFAULT_CHOICE } from '../../../../packages/shared/src/card-view.ts';
import { sortCards } from '../../../../packages/shared/src/filtering.ts';
import { cardRevision, toListCard } from '../../../../packages/shared/src/list-model.ts';
import type { PlaceCard } from '../../../../packages/shared/src/list-model.ts';
import { pluralize } from '../../../../packages/shared/src/present.ts';
import { disc } from './components.ts';
import { finderForm } from './filters.ts';

export interface MapInfo {
  /** "mock" draws a clearly labelled placeholder map (local and test only); "maptiler" loads real tiles. */
  mode: 'mock' | 'maptiler';
  key: string;
  style: string;
  /** west, south, east, north */
  bounds: readonly [number, number, number, number];
}

/**
 * One place card (owner decision 1 Dec 2026): name, type, Sound / Lighting / Crowds in a fixed order, quiet space where
 * known, at most one contextual note from recorded evidence, ONE evidence line, one clear action. The words come from the
 * shared card view so the browser can recompute exactly the same text when the visitor chooses another source or time of
 * day (SM-001). The data-* hooks are the contract with the enhancement: data-rev (SM-002), data-source / data-band /
 * data-filtered, data-line and data-role mark the text it may update, data-lat/lng place the pin.
 */
export function placeCard(card: PlaceCard): SafeHtml {
  const view = cardEvidenceView(card, DEFAULT_CHOICE);
  return html`<li class="place" data-id="${card.id}" data-rev="${cardRevision(toListCard(card))}" data-source="${view.source}" data-band="" data-filtered="false">
  <div><h2><a href="/locations/${card.id}">${card.name}</a></h2><p class="kind">${LOCATION_CATEGORY_LABELS[card.category]}</p></div>
  ${card.operational_status === 'temporarily_closed' ? html`<p class="closed">${icon('info', 18)}Temporarily closed</p>` : ''}
  <ul class="traits" data-role="traits" data-assessed="${String(view.assessed)}">${view.lines.map((l) => html`<li data-line="${l.id}"${l.known ? '' : ' class="unknown"'}>${disc(l.icon)}<span class="t">${l.text}</span></li>`)}${view.refuge ? html`<li data-role="refuge">${disc('leaf')}<span>${view.refuge}</span></li>` : ''}</ul>
  <p class="note" data-role="note"${view.note ? '' : ' hidden'}>${icon('info', 18)}<span class="t">${view.note?.text ?? ''}</span></p>
  <p class="basis" data-role="basis">${view.basis}</p>
  <span class="go" aria-hidden="true">See what to expect ${icon('arrow-right', 18)}</span>
</li>`;
}

export function explorePage(cards: readonly PlaceCard[], opts: { map: MapInfo | null; suggest?: boolean }): SafeHtml {
  const sorted = sortCards(cards, 'az');
  const empty = sorted.length === 0;
  const mapPane = opts.map
    ? html`<div class="map-pane js-only" id="map-pane" hidden data-mode="${opts.map.mode}" data-key="${opts.map.key}" data-style="${opts.map.style}" data-bounds="${opts.map.bounds.join(',')}">
      <a class="map-skip" href="#results">Skip the map and go to the list</a>
      <div id="map" class="map" role="region" aria-label="Map of places"></div>
      <ul id="peek" class="places peek" aria-label="Selected place" hidden></ul>
    </div>`
    : '';
  return html`<div class="home">
<h1>Find a place. See what to expect.</h1>
${empty ? '' : finderForm({ map: opts.map !== null })}
<p id="result-count" role="status">${pluralize(sorted.length, 'place', 'places')}</p>
<div id="stale-notice" class="notice" role="status" hidden></div>
${opts.map ? html`<p id="map-status" class="notice" role="status" hidden></p>` : ''}
${empty
    ? html`<div class="empty"><p><strong>No places have been published yet.</strong></p><p>The pilot is still being prepared. Please check back later.</p></div>`
    : html`<div class="split" id="split">
  <div class="rail">
    <div class="empty" id="no-match" hidden><p><strong>No places match these choices.</strong></p><p>Try removing a choice, or clear your preferences to see every place.</p></div>
    <ul class="places" id="results" aria-label="Places">${sorted.map(placeCard)}</ul>
    <details id="insufficient" hidden><summary id="insufficient-summary"></summary>
      <p class="small muted">There is not enough recorded information to compare these places with your choices. That does not mean they are unsuitable.</p>
      <ul id="insufficient-list"></ul>
    </details>
  </div>
  ${mapPane}
</div>`}
${opts.suggest ? html`<p class="suggest-link">Is a place missing? <a href="/suggest">Suggest it</a>.</p>` : ''}
</div>`;
}
