import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { EVIDENCE_VOLUME_TEXT, evidenceVolume } from '../../../../packages/shared/src/aggregation.ts';
import type { DimensionSummary } from '../../../../packages/shared/src/aggregation.ts';
import { DEFAULT_CHOICE } from '../../../../packages/shared/src/card-view.ts';
import {
  CATEGORIES, FACILITY_IDS, FACILITY_LABELS, LOCATION_CATEGORY_LABELS, TIME_BANDS, TIME_BAND_LABELS,
} from '../../../../packages/shared/src/framework.ts';
import type { CategoryDefinition, FacilityStatus, Rating } from '../../../../packages/shared/src/framework.ts';
import { PLAIN_IDS, basisText, chooseEvidence, leadSentence, noteText, plainLines, refugeLine, significantNotes } from '../../../../packages/shared/src/plain.ts';
import { describeDimension, formatDateLong, formatDateTimeAsDate, pluralize, ratingWord } from '../../../../packages/shared/src/present.ts';
import type { LocationProfile } from '../../../../packages/shared/src/read-model.ts';
import { categoryIcon, chevron, disc, notice, scale } from './components.ts';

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
  // Visits are h3 under the page's detail heading; visits inside the "earlier" group are h4 under its h3.
  const visit = (v: LocationProfile['official_visits'][number], level: 3 | 4) => {
    const heading = `${formatDateLong(v.visit_date)}, ${TIME_BAND_LABELS[v.time_band]}${v.qualifying ? ' (one of the two visits that qualified this place)' : ''}`;
    return html`<article class="visit ${v.historical ? 'historic' : ''}">
    ${level === 3 ? html`<h3>${heading}</h3>` : html`<h4>${heading}</h4>`}
    ${v.public_note ? html`<p>${v.public_note}</p>` : ''}
    ${ratingsTable(v.ratings)}
  </article>`;
  };
  return html`<p>Each visit is a separate dated observation by a trained assessor. Two visits show what was seen on those days; they do not show a trend or the best time to go.</p>
  ${p.official_visits_total > p.official_visits.length ? html`<p>Showing ${p.official_visits.length} of ${p.official_visits_total} visits.</p>` : ''}
  ${current.length > 0 ? html`<div>${current.map((v) => visit(v, 3))}</div>` : html`<div class="empty"><p>No visits by our team in the last 365 days.</p></div>`}
  ${historical.length > 0 ? html`<h3>Earlier visits (history, not current evidence)</h3><div>${historical.map((v) => visit(v, 4))}</div>` : ''}`;
}

function communitySection(p: LocationProfile): SafeHtml {
  const c = p.community;
  if (c.total_observations === 0) return html`<div class="empty"><p>No approved visitor reports in the last 365 days.</p></div>`;
  const bandsWithData = TIME_BANDS.filter((b) => p.community_by_band[b].total > 0);
  return html`<p>${pluralize(c.total_observations, 'approved report', 'approved reports')} in the last 365 days; newest visit ${c.latest_observed ? formatDateLong(c.latest_observed) : 'unknown'}. ${EVIDENCE_VOLUME_TEXT[evidenceVolume(c.total_observations)]}. This describes the amount of information, not how reliable it is. A report is one visit, not one person.</p>
  <div class="table-scroll"><table>
    <caption>How reports rated each category (number of reports giving each rating)</caption>
    <thead><tr><th scope="col">Category</th><th scope="col">Rated</th><th scope="col">Not assessed</th><th scope="col">Middle</th><th scope="col">1</th><th scope="col">2</th><th scope="col">3</th><th scope="col">4</th><th scope="col">5</th></tr></thead>
    <tbody>${CATEGORIES.map((def) => {
      const d = c.overall[def.id];
      return html`<tr><th scope="row">${def.label}</th><td>${d.count}</td><td>${d.unknown_count}</td><td>${d.count === 0 ? 'None' : describeDimension(def, d).replace(/ \(.*\)$/, '')}</td>${d.distribution.map((n) => html`<td>${n}</td>`)}</tr>`;
    })}</tbody>
  </table></div>
  <details><summary>Show by time of day (${bandsWithData.length} with reports)</summary>
    ${bandsWithData.map((b) => {
      const band = p.community_by_band[b];
      return html`<h3>${TIME_BAND_LABELS[b]}: ${pluralize(band.total, 'report', 'reports')}</h3>
      <div class="table-scroll"><table><caption class="visually-hidden">Ratings in this time band</caption>
        <thead><tr><th scope="col">Category</th><th scope="col">1</th><th scope="col">2</th><th scope="col">3</th><th scope="col">4</th><th scope="col">5</th></tr></thead>
        <tbody>${CATEGORIES.map((def) => html`<tr><th scope="row">${def.label}</th>${band.dimensions[def.id].map((n) => html`<td>${n}</td>`)}</tr>`)}</tbody></table></div>`;
    })}
  </details>`;
}

function facilitiesSection(p: LocationProfile): SafeHtml {
  const byId = new Map(p.facility_details.map((f) => [f.facility, f]));
  const read = p.venue_source?.checked_on ?? null;
  const intro = read
    ? html`<p>Listed from the venue's own published information, read on ${formatDateLong(read)}. "Not confirmed" means we did not find it published, not that the facility is missing. Quiet hours are shown only when the venue advertises them.</p>`
    : html`<p>Facilities are checked by the project team. "Not confirmed" means nobody has checked, not that the facility is missing. Quiet hours are shown only when the venue advertises them.</p>`;
  return html`${intro}
  <div class="table-scroll"><table>
    <caption class="visually-hidden">Facilities</caption>
    <thead><tr><th scope="col">Facility</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col">Checked on</th></tr></thead>
    <tbody>
      <tr><th scope="row">Quiet space</th><td>${FACILITY_TEXT[p.refuge_status]}</td><td>${p.refuge_note || ''}</td><td>${p.refuge_verified_on ? formatDateLong(p.refuge_verified_on) : 'Not recorded'}</td></tr>
      ${FACILITY_IDS.map((id) => {
        const f = byId.get(id);
        const status = f?.status ?? 'unknown';
        return html`<tr><th scope="row">${FACILITY_LABELS[id]}</th><td>${FACILITY_TEXT[status]}</td><td>${f?.detail ?? ''}</td><td>${f?.verified_on ? formatDateLong(f.verified_on) : 'Not recorded'}</td></tr>`;
      })}
    </tbody>
  </table></div>
  <p class="small muted">Quiet space information is recorded separately and is not worked out from the leaving rating. It is not a guarantee about evacuation, access or staff training.</p>`;
}


const more = (title: string, body: SafeHtml, open = false): SafeHtml =>
  html`<details class="more"${open ? ' open' : ''}><summary>${title} ${chevron()}</summary><div class="body">${body}</div></details>`;

export interface ProfileOptions {
  supportEmail: string | null;
  /** Show the Share your experience action (only where contributions are switched on). */
  sharing: boolean;
  /** Offer the short "something is wrong" form instead of an email link (only where corrections are switched on). */
  corrections?: boolean;
}

export function profilePage(p: LocationProfile, o: ProfileOptions): SafeHtml {
  const ev = chooseEvidence(p, DEFAULT_CHOICE);
  const evidence = ev.source === 'official' ? p.official : p.community;
  const srcName = ev.source === 'official' ? 'Our team' : 'Visitor reports';
  const lines = plainLines(ev, PLAIN_IDS);
  const notes = significantNotes(ev);
  const refuge = refugeLine(p);
  const other = ev.source === 'official' ? p.community : p.official;
  const report = o.corrections ? html`<a href="/correction/${p.id}">Report inaccurate information</a>` : o.supportEmail ? html`<a href="mailto:${o.supportEmail}">Report inaccurate information</a>` : html`<a href="/contact">Report inaccurate information</a>`;
  const known = lines.filter((l) => l.known).length > 0;
  const read = p.venue_source?.checked_on ?? null;
  const how = ev.observations === 0
    ? read ? 'Sound, light and crowd levels have not been assessed yet.' : 'Nothing has been recorded for this place yet.'
    : `${ev.source === 'official' ? `Recorded on ${pluralize(ev.observations, 'visit', 'visits')} by our team` : `Reported in ${pluralize(ev.observations, 'visit', 'visits')} by visitors`}${evidence.latest_observed ? `, most recently ${formatDateLong(evidence.latest_observed)}` : ''}. Conditions change from visit to visit, so this is a guide, not a promise.`;
  return html`<a class="back" href="/">${icon('arrow-right', 18)}All places</a>
<div class="profile-head">
  <h1>${p.name}</h1>
  <p class="muted">${LOCATION_CATEGORY_LABELS[p.category]} &middot; ${p.address}</p>
  <p class="who">${icon('check', 16)}${basisText(ev.source, ev.observations)}</p>
  ${p.venue_source ? html`<p class="venue-source">${read ? html`Information from the venue, checked ${formatDateLong(read)} &middot; ` : ''}<a href="${p.venue_source.url}" rel="noopener noreferrer">The venue's own page</a></p>` : ''}
</div>
${p.operational_status === 'temporarily_closed' ? notice('Temporarily closed', 'This place has been reported as temporarily closed. Check with the venue before travelling.') : ''}
${p.review_due ? notice('Review due', p.review_due_reason === 'no_official_visit' ? 'This place has no recorded visit by our team. The information may be out of date.' : 'The most recent visit by our team was more than 365 days ago. The information may be out of date.') : ''}
<div class="profile-grid">
<div>
<section aria-labelledby="expect">
  <h2 id="expect">What to expect</h2>
  <p class="lead">${p.public_summary || leadSentence(lines, ev.source)}</p>
  <p class="muted">${how}${other.total_observations > 0 ? ` ${ev.source === 'official' ? 'Visitor reports' : 'Earlier visits by our team'} are shown separately under More detail.` : ''}</p>
  ${refuge ? html`<div class="callout"><span class="ico">${icon('leaf', 22)}</span><div><strong>${refuge}</strong>${p.refuge_note ? html`<span class="muted">${p.refuge_note}</span>` : ''}</div></div>` : ''}
  ${notes.length > 0 ? html`<div class="callout note"><span class="ico">${icon('info', 22)}</span><div><strong>Worth knowing</strong><ul>${notes.map((n) => html`<li>${noteText(n, ev.source)}</li>`)}</ul></div></div>` : ''}
  ${known ? html`<ul class="tiles">${lines.map((l) => html`<li class="tile${l.known ? '' : ' unknown'}">${disc(l.icon, 24)}<div><h3>${l.label}</h3><p>${l.text}</p></div></li>`)}</ul>` : ''}
</section>
</div>
<aside class="profile-aside" aria-label="Share and correct">
  ${o.sharing ? html`<div class="sharebox"><h2>Been here?</h2><p>Tell us what it was like. A few quick questions, and you can skip any you are not sure about.</p><a class="btn" href="/contribute/${p.id}">${icon('message-circle', 20)}Share your experience</a></div>` : ''}
  <p class="small">${report}</p>
</aside>
</div>
<h2 class="visually-hidden">More detail</h2>
${more('Scores and ratings', evidence.total_observations === 0
    ? html`<div class="empty"><p>No ratings are shown because nothing has been recorded for this place.</p></div>`
    : html`<p class="muted small">These summaries use ${srcName === 'Our team' ? 'visits by our team' : 'visitor reports'} from the last 365 days. Official and visitor information are never combined. A higher or lower number is not better or worse: it describes what was observed.</p>${CATEGORIES.map((def) => dimensionSection(def, evidence.overall[def.id], srcName))}`)}
${p.verification === 'official' || p.official_visits.length > 0 ? more('Visits and assessments', visitsSection(p)) : ''}
${more('Visitor reports', communitySection(p))}
${more('Facilities and quiet space', facilitiesSection(p))}
${more('About this information', html`<p>${read ? 'Ratings come from recorded visits, and conditions change. The summary, quiet space and facilities for this place come from the venue\'s own published information, not from our visits.' : 'Descriptions come from recorded visits, not from the venue, and conditions change.'} Our team's visits are two separate assessments by trained assessors; visitor reports are checked by a moderator and are shown separately, never averaged together. <a href="/guide">How ratings work</a></p>
<dl class="facts">
  <dt>Last observed</dt><dd>${p.last_observed ? formatDateLong(p.last_observed) : 'No observation date yet'}</dd>
  ${p.official_reviewed_at ? html`<dt>Approved as assessed</dt><dd>${formatDateTimeAsDate(p.official_reviewed_at)}</dd>` : ''}
  <dt>Page updated</dt><dd>${formatDateTimeAsDate(p.last_updated)}</dd>
</dl>
<p>${report}</p>`)}
<p class="disclaimer">This describes what was observed on recorded visits. It is not a promise about what you will find, and it is not advice about what suits you.</p>`;
}
