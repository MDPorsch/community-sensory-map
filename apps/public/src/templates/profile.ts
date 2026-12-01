import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { EVIDENCE_VOLUME_TEXT, evidenceVolume, selectEvidence } from '../../../../packages/shared/src/aggregation.ts';
import type { DimensionSummary } from '../../../../packages/shared/src/aggregation.ts';
import {
  CATEGORIES, FACILITY_IDS, FACILITY_LABELS, LOCATION_CATEGORY_LABELS, TIME_BANDS, TIME_BAND_LABELS,
} from '../../../../packages/shared/src/framework.ts';
import type { CategoryDefinition, FacilityStatus, Rating } from '../../../../packages/shared/src/framework.ts';
import { describeDimension, formatDateLong, formatDateTimeAsDate, pluralize, ratingWord, sourceLabel } from '../../../../packages/shared/src/present.ts';
import type { LocationProfile } from '../../../../packages/shared/src/read-model.ts';
import { badge, breadcrumb, categoryIcon, notice, scale } from './components.ts';

const FACILITY_TEXT: Record<FacilityStatus, string> = { present: 'Present', absent: 'Not present', unknown: 'Not confirmed' };

function dimensionSection(def: CategoryDefinition, dim: DimensionSummary, sourceName: string): SafeHtml {
  const observed: Rating[] = [];
  if (dim.min !== null && dim.max !== null) {
    for (const r of [1, 2, 3, 4, 5] as const) if (dim.distribution[r - 1]) observed.push(r);
  }
  return html`<section class="dimension" aria-labelledby="dim-${def.id}">
  <h3 id="dim-${def.id}">${categoryIcon(def, 24)}${def.label}</h3>
  <p>${scale(dim.min, dim.max)} <strong>${describeDimension(def, dim)}</strong></p>
  <p class="meta muted">${sourceName}: ${pluralize(dim.count, 'rating', 'ratings')}${dim.unknown_count > 0 ? `; ${dim.unknown_count} not assessed` : ''}.</p>
  ${observed.length > 0
    ? html`<ul>${observed.map((r) => html`<li><strong>${r} of 5:</strong> ${def.anchors[r]}</li>`)}</ul>`
    : html`<p>Not yet assessed.</p>`}
</section>`;
}

function ratingsTable(visitRatings: LocationProfile['official_visits'][number]['ratings']): SafeHtml {
  return html`<div class="table-scroll"><table>
  <caption class="visually-hidden">Ratings for this visit</caption>
  <thead><tr><th scope="col">Category</th><th scope="col">Rating</th></tr></thead>
  <tbody>${CATEGORIES.map((def) => {
    const r = visitRatings[def.id];
    return html`<tr><th scope="row">${def.label}</th><td>${r === null ? 'Not assessed' : html`${r} of 5: ${ratingWord(def, r)}`}</td></tr>`;
  })}</tbody></table></div>`;
}

function visitsSection(p: LocationProfile): SafeHtml {
  if (p.verification !== 'official' && p.official_visits.length === 0) return html``;
  const current = p.official_visits.filter((v) => !v.historical);
  const historical = p.official_visits.filter((v) => v.historical);
  // Visits are h3 under the section's h2; visits inside the "earlier" group are h4 under its h3.
  const visit = (v: LocationProfile['official_visits'][number], level: 3 | 4) => {
    const heading = `${formatDateLong(v.visit_date)}, ${TIME_BAND_LABELS[v.time_band]}${v.qualifying ? ' (one of the two visits that qualified this place)' : ''}`;
    return html`<article class="visit ${v.historical ? 'historic' : ''}">
    ${level === 3 ? html`<h3>${heading}</h3>` : html`<h4>${heading}</h4>`}
    ${v.public_note ? html`<p>${v.public_note}</p>` : ''}
    ${ratingsTable(v.ratings)}
  </article>`;
  };
  return html`<section aria-labelledby="official-visits">
  <h2 id="official-visits">Official assessment visits</h2>
  <p>Each visit is a separate dated observation by a trained assessor. Two visits show what was seen on those days; they do not show a trend or the best time to go.</p>
  ${p.official_visits_total > p.official_visits.length ? html`<p>Showing ${p.official_visits.length} of ${p.official_visits_total} visits.</p>` : ''}
  ${current.length > 0 ? html`<div>${current.map((v) => visit(v, 3))}</div>` : html`<div class="empty"><p>No official visits in the last 365 days.</p></div>`}
  ${historical.length > 0 ? html`<h3>Earlier visits (history, not current evidence)</h3><div>${historical.map((v) => visit(v, 4))}</div>` : ''}
</section>`;
}

function communitySection(p: LocationProfile): SafeHtml {
  const c = p.community;
  if (c.total_observations === 0) {
    return html`<section aria-labelledby="community"><h2 id="community">Community contributions</h2>
    <div class="empty"><p>No approved community contributions in the last 365 days.</p></div></section>`;
  }
  const bandsWithData = TIME_BANDS.filter((b) => p.community_by_band[b].total > 0);
  return html`<section aria-labelledby="community">
  <h2 id="community">Community contributions</h2>
  <p>${pluralize(c.total_observations, 'approved contribution', 'approved contributions')} in the last 365 days; newest visit ${c.latest_observed ? formatDateLong(c.latest_observed) : 'unknown'}. ${EVIDENCE_VOLUME_TEXT[evidenceVolume(c.total_observations)]}. This describes the amount of information, not how reliable it is. A contribution is one report, not one person.</p>
  <div class="table-scroll"><table>
    <caption>How contributions rated each category (number of contributions giving each rating)</caption>
    <thead><tr><th scope="col">Category</th><th scope="col">Rated</th><th scope="col">Not assessed</th><th scope="col">Middle</th><th scope="col">1</th><th scope="col">2</th><th scope="col">3</th><th scope="col">4</th><th scope="col">5</th></tr></thead>
    <tbody>${CATEGORIES.map((def) => {
      const d = c.overall[def.id];
      return html`<tr><th scope="row">${def.label}</th><td>${d.count}</td><td>${d.unknown_count}</td><td>${d.count === 0 ? 'None' : describeDimension(def, d).replace(/ \(.*\)$/, '')}</td>${d.distribution.map((n) => html`<td>${n}</td>`)}</tr>`;
    })}</tbody>
  </table></div>
  <details><summary>Show by time of day (${bandsWithData.length} with contributions)</summary>
    ${bandsWithData.map((b) => {
      const band = p.community_by_band[b];
      return html`<h3>${TIME_BAND_LABELS[b]}: ${pluralize(band.total, 'contribution', 'contributions')}</h3>
      <div class="table-scroll"><table><caption class="visually-hidden">Ratings in this time band</caption>
        <thead><tr><th scope="col">Category</th><th scope="col">1</th><th scope="col">2</th><th scope="col">3</th><th scope="col">4</th><th scope="col">5</th></tr></thead>
        <tbody>${CATEGORIES.map((def) => html`<tr><th scope="row">${def.label}</th>${band.dimensions[def.id].map((n) => html`<td>${n}</td>`)}</tr>`)}</tbody></table></div>`;
    })}
  </details>
</section>`;
}

function facilitiesSection(p: LocationProfile): SafeHtml {
  const byId = new Map(p.facility_details.map((f) => [f.facility, f]));
  return html`<section aria-labelledby="facilities">
  <h2 id="facilities">Facilities and refuge</h2>
  <p>Facilities are checked by the project team. "Not confirmed" means nobody has checked, not that the facility is missing. Quiet hours are shown only when the venue advertises them.</p>
  <div class="table-scroll"><table>
    <caption class="visually-hidden">Facilities</caption>
    <thead><tr><th scope="col">Facility</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col">Checked on</th></tr></thead>
    <tbody>
      <tr><th scope="row">Quiet refuge area</th><td>${FACILITY_TEXT[p.refuge_status]}</td><td>${p.refuge_note || ''}</td><td>${p.refuge_verified_on ? formatDateLong(p.refuge_verified_on) : 'Not recorded'}</td></tr>
      ${FACILITY_IDS.map((id) => {
        const f = byId.get(id);
        const status = f?.status ?? 'unknown';
        return html`<tr><th scope="row">${FACILITY_LABELS[id]}</th><td>${FACILITY_TEXT[status]}</td><td>${f?.detail ?? ''}</td><td>${f?.verified_on ? formatDateLong(f.verified_on) : 'Not recorded'}</td></tr>`;
      })}
    </tbody>
  </table></div>
  <p class="small muted">Refuge information is recorded separately and is not worked out from the exit and refuge rating. It is not a guarantee about evacuation, access or staff training.</p>
</section>`;
}

export function profilePage(p: LocationProfile, supportEmail: string | null): SafeHtml {
  const { source, evidence } = selectEvidence(p, 'auto');
  const srcName = source === 'official' ? 'Official assessment' : 'Community contributions';
  const label = sourceLabel(p);
  const report = supportEmail ? html`<a href="mailto:${supportEmail}">Report inaccurate information</a>` : html`<a href="/contact">Report inaccurate information</a>`;
  return html`${breadcrumb([{ label: 'Explore places', href: '/' }, { label: p.name }])}
<div class="profile-head">
  <h1>${p.name}</h1>
  <p class="meta muted">${LOCATION_CATEGORY_LABELS[p.category]} &middot; ${p.address}</p>
  <p>${badge(label, p.verification === 'official')}</p>
</div>
${p.operational_status === 'temporarily_closed' ? notice('Temporarily closed', 'This place has been reported as temporarily closed. Check with the venue before travelling.') : ''}
${p.review_due ? notice('Review due', p.review_due_reason === 'no_official_visit' ? 'This place has no recorded official visit. The information may be out of date.' : 'The most recent official visit was more than 365 days ago. The information may be out of date.') : ''}
<p>${report}</p>

<h2>What to expect</h2>
<p>${p.public_summary || 'No summary recorded.'}</p>
<dl class="facts">
  <dt>Evidence shown</dt><dd>${srcName}${evidence.total_observations > 0 ? html`: ${pluralize(evidence.total_observations, source === 'official' ? 'visit' : 'contribution', source === 'official' ? 'visits' : 'contributions')}` : ': none yet'}</dd>
  <dt>Last observed</dt><dd>${p.last_observed ? formatDateLong(p.last_observed) : 'No observation date yet'}</dd>
  ${p.official_reviewed_at ? html`<dt>Approved as official</dt><dd>${formatDateTimeAsDate(p.official_reviewed_at)}</dd>` : ''}
</dl>
<p class="muted">Conditions vary by person and visit; this guide is not a guarantee. A higher or lower number is not better or worse: it describes what was observed.</p>

<h2>Sensory profile</h2>
${evidence.total_observations === 0
    ? html`<div class="empty"><p><strong>No sensory observations yet.</strong></p><p>No ratings are shown because nothing has been recorded for this place.</p></div>`
    : html`<p>These summaries use the ${srcName.toLowerCase()} for the last 365 days. Official and community information are never combined.</p>
${CATEGORIES.map((def) => dimensionSection(def, evidence.overall[def.id], srcName))}`}
${visitsSection(p)}
${communitySection(p)}
${facilitiesSection(p)}
<p class="small muted">${icon('check', 16)} Last updated ${formatDateTimeAsDate(p.last_updated)}.</p>`;
}
