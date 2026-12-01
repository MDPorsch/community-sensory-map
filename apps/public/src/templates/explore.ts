import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import type { LocationCard } from '../../../../packages/shared/src/aggregation.ts';
import { LOCATION_CATEGORY_LABELS } from '../../../../packages/shared/src/framework.ts';
import { cardEvidenceView, DEFAULT_CHOICE } from '../../../../packages/shared/src/card-view.ts';
import { cardRevision } from '../../../../packages/shared/src/snapshot.ts';
import { categoryDefinition, formatDateLong, pluralize, sourceLabel } from '../../../../packages/shared/src/present.ts';
import { sortCards } from '../../../../packages/shared/src/filtering.ts';
import { badge, categoryIcon } from './components.ts';
import { filtersForm } from './filters.ts';

const REFUGE_TEXT = { present: 'Present', absent: 'Not present', unknown: 'Not confirmed' } as const;

/**
 * One place card. The evidence lines come from the shared card view (packages/shared/src/card-view.ts) so the browser
 * can recompute exactly the same lines when the visitor chooses another source or time of day (SM-001). The data-*
 * hooks are the contract with the enhancement: data-rev lets the page notice a changed place (SM-002), data-source and
 * data-band say which evidence the lines describe, data-role/data-dim mark the text the enhancement may update.
 */
export function locationCard(card: LocationCard): SafeHtml {
  const view = cardEvidenceView(card, DEFAULT_CHOICE);
  const label = sourceLabel(card);
  const hasData = view.observations > 0;
  return html`<li class="card" data-id="${card.id}" data-rev="${cardRevision(card)}" data-source="${view.source}" data-band="" data-filtered="false">
  <h2><a href="/locations/${card.id}">${card.name}</a></h2>
  <p class="meta">${LOCATION_CATEGORY_LABELS[card.category]} &middot; ${card.address}</p>
  <p>${badge(label, card.verification === 'official')}</p>
  ${card.operational_status === 'temporarily_closed'
    ? html`<div class="notice"><strong>Temporarily closed</strong>This place has been reported as temporarily closed.</div>`
    : ''}
  <p class="meta" data-role="basis">${view.basis}</p>
  <dl data-role="dimensions"${hasData ? '' : ' hidden'}>${view.dimensions.map((d) => {
    const def = categoryDefinition(d.id);
    return html`<dt>${categoryIcon(def, 18)}${d.label}</dt><dd data-dim="${d.id}">${d.text}</dd>`;
  })}</dl>
  <p class="meta">Quiet refuge: ${REFUGE_TEXT[card.refuge_status]}. ${card.last_observed ? `Last observed ${formatDateLong(card.last_observed)}.` : 'No observation date yet.'}</p>
  <p class="actions"><a class="btn secondary" href="/locations/${card.id}">View sensory profile<span class="visually-hidden"> for ${card.name}</span></a></p>
</li>`;
}

export function explorePage(cards: readonly LocationCard[], cityName: string): SafeHtml {
  const sorted = sortCards(cards, 'az');
  return html`<h1>Explore places</h1>
<p class="lede">Sensory information from recorded visits to public places in ${cityName}. It describes what was observed, not what suits you. Everyone's preferences are different, and conditions change from visit to visit.</p>
${sorted.length === 0 ? '' : filtersForm()}
<p id="result-count" role="status">${pluralize(sorted.length, 'place', 'places')}</p>
<div id="stale-notice" class="notice" role="status" hidden></div>
${sorted.length === 0
    ? html`<div class="empty"><p><strong>No places have been published yet.</strong></p><p>The pilot is still being prepared. Please check back later.</p></div>`
    : html`<div class="empty" id="no-match" hidden><p><strong>No places match these choices.</strong></p><p>Try removing a choice, or use Clear filters to see every place.</p></div>
<ul class="cards" id="results">${sorted.map(locationCard)}</ul>
<details id="insufficient" hidden><summary id="insufficient-summary"></summary>
  <p class="small muted">There are not enough recorded visits to compare these places with your choices. That does not mean they are unsuitable.</p>
  <ul id="insufficient-list"></ul>
</details>`}`;
}
