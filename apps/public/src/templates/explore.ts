import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { BRAND_TAGLINE } from '../../../../packages/shared/src/brand.ts';
import { CATEGORY_ICON } from '../../../../packages/shared/src/category-art.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { LOCATION_CATEGORY_LABELS } from '../../../../packages/shared/src/framework.ts';
import { cardEvidenceView, DEFAULT_CHOICE } from '../../../../packages/shared/src/card-view.ts';
import { sortCards } from '../../../../packages/shared/src/filtering.ts';
import { cardRevision, toListCard } from '../../../../packages/shared/src/list-model.ts';
import type { PlaceCard } from '../../../../packages/shared/src/list-model.ts';
import { pluralize } from '../../../../packages/shared/src/present.ts';
import { disc, dots } from './components.ts';
import { finderForm } from './filters.ts';

export interface MapInfo {
  /** "mock" draws a clearly labelled placeholder map (local and test only); "maptiler" loads real tiles. */
  mode: 'mock' | 'maptiler';
  key: string;
  style: string;
  /** west, south, east, north */
  bounds: readonly [number, number, number, number];
  /** Which renderer: Leaflet with raster tiles, or MapLibre GL with the vector style (see docs/MAPPING.md). */
  engine: 'leaflet' | 'gl';
}

/**
 * One place card: kind of place, name, Sound / Lighting / Crowds in a fixed order (each row: icon, words, the five dots), quiet
 * space where known, at most one note from recorded evidence, ONE evidence line, one clear action. Every row has the same
 * three columns, so cards line up and a long phrase wraps inside its own row instead of pushing its neighbours about. The words
 * come from the shared card view so the browser can recompute exactly the same text when the visitor chooses another source or
 * time of day (SM-001). The data-* hooks are the contract with the enhancement: data-rev (SM-002), data-source / data-band /
 * data-filtered, data-line and data-role mark what it may update, data-lat/lng place the pin.
 */
export function placeCard(card: PlaceCard, demo = false): SafeHtml {
  const view = cardEvidenceView(card, DEFAULT_CHOICE, demo);
  return html`<li class="place" data-id="${card.id}" data-rev="${cardRevision(toListCard(card))}" data-source="${view.source}" data-band="" data-filtered="false">
  <div class="place-head">${disc(CATEGORY_ICON[card.category], 20)}<div><h2><a href="/locations/${card.id}">${card.name}</a></h2><p class="kind">${LOCATION_CATEGORY_LABELS[card.category]}</p></div></div>
  ${card.operational_status === 'temporarily_closed' ? html`<p class="closed">${icon('info', 18)}Temporarily closed</p>` : ''}
  <ul class="traits" data-role="traits" data-assessed="${String(view.assessed)}">${view.lines.map((l) => html`<li data-line="${l.id}"${l.known ? '' : ' class="unknown"'}>${icon(l.icon, 20)}<span><span class="t">${l.text}</span><span class="range">${l.range ?? ''}</span></span>${dots(l.mask)}</li>`)}${view.refuge ? html`<li data-role="refuge">${icon('leaf', 20)}<span>${view.refuge}</span></li>` : ''}</ul>
  <p class="note" data-role="note"${view.note ? '' : ' hidden'}>${icon('info', 18)}<span class="t">${view.note?.text ?? ''}</span></p>
  <p class="basis" data-role="basis">${view.basis}</p>
  <span class="go" aria-hidden="true">See what to expect ${icon('arrow-right', 18)}</span>
</li>`;
}

/**
 * The Explore workspace. ONE container holds the heading, the search and the controls, and below them the list and the map as two
 * panels of a single grid: they share their top and bottom edges, the map is never sized by its content, and the list scrolls
 * inside its own panel (see styles.css "Explore"). The server renders every place; the script only enhances it.
 */
export function explorePage(cards: readonly PlaceCard[], opts: { map: MapInfo | null; suggest?: boolean; demo?: boolean }): SafeHtml {
  const sorted = sortCards(cards, 'az');
  const empty = sorted.length === 0;
  const m = opts.map;
  const mapPane = m
    ? html`<section class="panel map-pane js-only" id="map-pane" aria-label="Map" data-mode="${m.mode}" data-engine="${m.engine}" data-key="${m.key}" data-style="${m.style}" data-bounds="${m.bounds.join(',')}">
      <a class="map-skip" href="#results">Skip the map and go to the list</a>
      <div id="map" class="map" role="region" aria-label="Map of places"><p class="map-loading" id="map-loading">Loading the map&hellip;</p></div>
      <div class="map-tools" id="map-tools" role="group" aria-label="Map controls">
        <button type="button" class="tool" id="map-zoom-in" aria-label="Zoom in">${icon('plus', 20)}</button>
        <button type="button" class="tool" id="map-zoom-out" aria-label="Zoom out">${icon('minus', 20)}</button>
        <button type="button" class="tool" id="map-fit" aria-label="Show the whole area">${icon('maximize-2', 20)}</button>
        ${m.engine === 'gl' ? html`<button type="button" class="tool" id="map-hills" aria-pressed="false" aria-label="Show hills" title="Show hills" hidden>${icon('mountain-snow', 20)}</button>` : ''}
      </div>
      ${m.mode === 'maptiler' ? html`<a class="map-logo" href="https://www.maptiler.com/" aria-label="MapTiler"><img src="https://api.maptiler.com/resources/logo.svg" alt="MapTiler" width="80" height="20"></a>` : ''}
      <div class="peek-slot"><p class="peek-hint" id="peek-hint">Choose a pin to preview a place here.</p><ul id="peek" class="places peek" aria-label="Selected place" hidden></ul></div>
    </section>`
    : '';
  return html`<div class="explore" id="explore" data-view="${m ? 'map' : 'list'}" data-demo="${String(opts.demo === true)}">
  <div class="explore-bar">
    <div class="heading"><h1>${BRAND_TAGLINE.replace(/\.$/, '')}</h1><p class="tagline">Find a place and see what to expect.</p></div>
    ${empty ? '' : finderForm({ map: m !== null })}
    ${m ? html`<p id="map-status" class="notice map-status" role="status" hidden></p>` : ''}
  </div>
  ${empty
    ? html`<div class="empty"><p><strong>No places have been published yet.</strong></p><p>The pilot is still being prepared. Please check back later.</p></div>`
    : html`<div class="split" id="split">
  <section class="panel rail" aria-label="Places">
    <div class="panel-head"><p id="result-count" role="status">${pluralize(sorted.length, 'place', 'places')}</p>${opts.suggest ? html`<a href="/suggest" class="small">Is a place missing? Suggest it</a>` : ''}</div>
    <div class="rail-scroll">
      <div id="stale-notice" class="notice" role="status" hidden></div>
      <div class="empty" id="no-match" hidden><p><strong>No places match these choices.</strong></p><p>Try removing a choice, or clear your preferences to see every place.</p></div>
      <ul class="places" id="results" aria-label="Places">${sorted.map((c) => placeCard(c, opts.demo === true))}</ul>
      <details id="insufficient" hidden><summary id="insufficient-summary"></summary>
        <p class="small muted">There is not enough recorded information to compare these places with your choices. That does not mean they are unsuitable.</p>
        <ul id="insufficient-list"></ul>
      </details>
    </div>
  </section>
  ${mapPane}
</div>`}
</div>`;
}
