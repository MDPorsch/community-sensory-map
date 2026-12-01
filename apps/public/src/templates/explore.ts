import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { selectEvidence, evidenceVolume, EVIDENCE_VOLUME_TEXT } from '../../../../packages/shared/src/aggregation.ts';
import type { LocationCard } from '../../../../packages/shared/src/aggregation.ts';
import { LOCATION_CATEGORY_LABELS } from '../../../../packages/shared/src/framework.ts';
import type { CategoryId } from '../../../../packages/shared/src/framework.ts';
import { categoryDefinition, describeDimension, formatDateLong, pluralize, sourceLabel } from '../../../../packages/shared/src/present.ts';
import { sortCards } from '../../../../packages/shared/src/filtering.ts';
import { badge, categoryIcon } from './components.ts';
import { filtersForm } from './filters.ts';

const CARD_DIMENSIONS: readonly CategoryId[] = ['sound_level', 'lighting_level', 'crowd_level'];
const REFUGE_TEXT = { present: 'Present', absent: 'Not present', unknown: 'Not confirmed' } as const;

export function locationCard(card: LocationCard): SafeHtml {
  const { source, evidence } = selectEvidence(card, 'auto');
  const unit = source === 'official' ? 'visit' : 'contribution';
  const label = sourceLabel(card);
  const hasData = evidence.total_observations > 0;
  return html`<li class="card" data-id="${card.id}">
  <h2><a href="/locations/${card.id}">${card.name}</a></h2>
  <p class="meta">${LOCATION_CATEGORY_LABELS[card.category]} &middot; ${card.address}</p>
  <p>${badge(label, card.verification === 'official')}</p>
  ${card.operational_status === 'temporarily_closed'
    ? html`<div class="notice"><strong>Temporarily closed</strong>This place has been reported as temporarily closed.</div>`
    : ''}
  ${hasData
    ? html`<p class="meta">${source === 'official' ? 'Official assessment' : 'Community contributions'}: ${pluralize(evidence.total_observations, unit, `${unit}s`)}. ${EVIDENCE_VOLUME_TEXT[evidenceVolume(evidence.total_observations)]}.</p>
  <dl>${CARD_DIMENSIONS.map((id) => {
        const def = categoryDefinition(id);
        return html`<dt>${categoryIcon(def, 18)}${def.label}</dt><dd>${describeDimension(def, evidence.overall[id])}</dd>`;
      })}</dl>`
    : html`<p>No sensory observations yet.</p>`}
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
${sorted.length === 0
    ? html`<div class="empty"><p><strong>No places have been published yet.</strong></p><p>The pilot is still being prepared. Please check back later.</p></div>`
    : html`<div class="empty" id="no-match" hidden><p><strong>No places match these choices.</strong></p><p>Try removing a choice, or use Clear filters to see every place.</p></div>
<ul class="cards" id="results">${sorted.map(locationCard)}</ul>
<details id="insufficient" hidden><summary id="insufficient-summary"></summary>
  <p class="small muted">There are not enough recorded visits to compare these places with your choices. That does not mean they are unsuitable.</p>
  <ul id="insufficient-list"></ul>
</details>`}`;
}
