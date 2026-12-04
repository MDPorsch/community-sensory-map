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
import { CARD_PLAIN_IDS, PLAIN_IDS, bandName, basisText, chooseEvidence, leadSentence, noteText, plainLines, refugeLine, significantNotes } from '../../../../packages/shared/src/plain.ts';
import { describeDimension, formatDateLong, formatDateTimeAsDate, pluralize, ratingWord } from '../../../../packages/shared/src/present.ts';
import type { LocationProfile } from '../../../../packages/shared/src/read-model.ts';
import { categoryIcon, chevron, disc, dots, notice, scale } from './components.ts';
import { CATEGORY_ICON, categoryArt } from '../../../../packages/shared/src/category-art.ts';
import { photoFor } from '../photos.ts';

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

function visitsSection(p: LocationProfile, demo = false): SafeHtml {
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
  return html`<p>${demo ? 'Simulated: the assessments below were made up for this demonstration and nobody carried them out. Each is a separate dated observation. Two visits show what would have been seen on those days; they do not show a trend or the best time to go.' : 'Each visit is a separate dated observation by a trained assessor. Two visits show what was seen on those days; they do not show a trend or the best time to go.'}</p>
  ${p.official_visits_total > p.official_visits.length ? html`<p>Showing ${p.official_visits.length} of ${p.official_visits_total} visits.</p>` : ''}
  ${current.length > 0 ? html`<div>${current.map((v) => visit(v, 3))}</div>` : html`<div class="empty"><p>No visits by our team in the last 365 days.</p></div>`}
  ${historical.length > 0 ? html`<h3>Earlier visits (history, not current evidence)</h3><div>${historical.map((v) => visit(v, 4))}</div>` : ''}`;
}

function communitySection(p: LocationProfile, demo = false): SafeHtml {
  const c = p.community;
  if (c.total_observations === 0) return html`<div class="empty"><p>No approved visitor reports in the last 365 days.</p></div>`;
  const bandsWithData = TIME_BANDS.filter((b) => p.community_by_band[b].total > 0);
  return html`<p>${demo ? 'Simulated: ' : ''}${pluralize(c.total_observations, 'approved report', 'approved reports')} in the last 365 days; newest visit ${c.latest_observed ? formatDateLong(c.latest_observed) : 'unknown'}. ${EVIDENCE_VOLUME_TEXT[evidenceVolume(c.total_observations)]}. This describes the amount of information, not how reliable it is. A report is one visit, not one person.</p>
  <div class="table-scroll"><table>
    <caption>How ${demo ? 'simulated ' : ''}reports rated each category (number of reports giving each rating)</caption>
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
  /** A demonstration deployment: every observation shown is simulated, and the page says so. */
  demo?: boolean;
}

const BAND_ORDER = TIME_BANDS.filter((b) => b !== 'unknown');
const sentence = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** "Often reported as quiet" -> "Quiet": the short form used where a column is narrow. */
const shortWords = (text: string): string => sentence(text.replace(/^(Recorded|Often reported|Reported) as /, ''));

/** One characteristic as a row: icon, name, the words (the primary information), the range in words, and the five dots. */
function senseRow(l: ReturnType<typeof plainLines>[number]): SafeHtml {
  return html`<li class="row${l.known ? '' : ' unknown'}">${disc(l.icon, 22)}<div><h3>${l.label}</h3><p>${l.varies ? 'Varies' : l.text}<span class="range">${l.range ?? ''}</span></p></div>${dots(l.mask)}</li>`;
}

/** The three main characteristics, one column per time of day that has any evidence; words first, dots beside them. */
function timeOfDay(p: LocationProfile, source: 'official' | 'community'): SafeHtml | null {
  const cols = BAND_ORDER.map((b) => {
    const ev = chooseEvidence(p, { source, time: b });
    return { b, ev, lines: plainLines(ev, CARD_PLAIN_IDS) };
  }).filter((c) => c.ev.observations > 0);
  if (cols.length === 0) return null;
  return html`<div class="timegrid" style="--n:${String(cols.length)}">${cols.map((c) => html`<div class="col"><h3>${bandName(c.b)} <span class="muted small">(${c.ev.observations})</span></h3>${c.lines.map((l) => html`<div class="cell${l.known ? '' : ' none'}"><b>${l.label}</b><span>${l.known ? (l.varies ? 'Varies' : shortWords(l.text)) : 'No reports'}</span>${l.known ? dots(l.mask) : ''}</div>`)}</div>`)}</div>`;
}

export function profilePage(p: LocationProfile, o: ProfileOptions): SafeHtml {
  const ev = chooseEvidence(p, DEFAULT_CHOICE);
  const evidence = ev.source === 'official' ? p.official : p.community;
  const srcName = ev.source === 'official' ? 'Our team' : 'Visitor reports';
  const srcLabel = o.demo === true ? (ev.source === 'official' ? 'Simulated assessments' : 'Simulated visitor reports') : srcName;
  const lines = plainLines(ev, PLAIN_IDS);
  const notes = significantNotes(ev);
  const refuge = refugeLine(p);
  const other = ev.source === 'official' ? p.community : p.official;
  const report = o.corrections ? html`<a href="/correction/${p.id}">Report inaccurate information</a>` : o.supportEmail ? html`<a href="mailto:${o.supportEmail}">Report inaccurate information</a>` : html`<a href="/contact">Report inaccurate information</a>`;
  const known = lines.filter((l) => l.known).length > 0;
  const read = p.venue_source?.checked_on ?? null;
  const how = ev.observations === 0
    ? read ? 'Sound, light and crowd levels have not been assessed yet.' : 'Nothing has been recorded for this place yet.'
    : `${o.demo === true ? (ev.source === 'official' ? `Simulated: ${pluralize(ev.observations, 'assessment', 'assessments')}` : `Simulated: ${pluralize(ev.observations, 'visitor report', 'visitor reports')}`) : ev.source === 'official' ? `Recorded on ${pluralize(ev.observations, 'visit', 'visits')} by our team` : `Reported in ${pluralize(ev.observations, 'visit', 'visits')} by visitors`}${evidence.latest_observed ? `, most recently ${formatDateLong(evidence.latest_observed)}` : ''}. Conditions change from visit to visit, so this is a guide, not a promise.`;
  const photo = photoFor(p.id);
  const byBand = ev.observations > 0 ? timeOfDay(p, ev.source) : null;
  const present = p.facility_details.filter((f) => f.status === 'present');
  const unconfirmed = p.facility_details.filter((f) => f.status === 'unknown').length;
  const mainThree = lines.filter((l) => CARD_PLAIN_IDS.includes(l.id));
  const others = lines.filter((l) => !CARD_PLAIN_IDS.includes(l.id));
  return html`<p class="span-all back-row"><a class="back" href="/">${icon('arrow-right', 18)}All places</a></p>
<div class="profile-hero">
  <figure class="profile-media">
    <div class="frame">${photo ? html`<img src="${photo.src}" alt="${photo.alt}" width="${photo.width}" height="${photo.height}" style="object-position:${photo.position}" decoding="async" fetchpriority="high">` : categoryArt(p.category)}</div>
    <figcaption>${photo ? html`${photo.credit} <a href="${photo.page}" rel="noopener noreferrer">Source and licence</a>` : 'A drawing of a kind of place, not a photograph of this venue.'}</figcaption>
  </figure>
  <div class="profile-id">
    <p class="meta">${disc(CATEGORY_ICON[p.category], 18)} ${LOCATION_CATEGORY_LABELS[p.category]}</p>
    <h1>${p.name}</h1>
    <p class="meta">${p.address}</p>
    <p class="who">${icon('check', 16)}${basisText(ev.source, ev.observations, null, o.demo === true)}</p>
    ${p.venue_source ? html`<p class="venue-source">${read ? html`Information from the venue, checked ${formatDateLong(read)} &middot; ` : ''}<a href="${p.venue_source.url}" rel="noopener noreferrer">The venue's own page</a></p>` : ''}
    ${p.operational_status === 'temporarily_closed' ? notice('Temporarily closed', 'This place has been reported as temporarily closed. Check with the venue before travelling.') : ''}
    ${p.review_due ? notice('Review due', p.review_due_reason === 'no_official_visit' ? 'This place has no recorded visit by our team. The information may be out of date.' : 'The most recent visit by our team was more than 365 days ago. The information may be out of date.') : ''}
    ${o.sharing ? html`<div class="cta"><a class="btn" href="/contribute/${p.id}">${icon('message-circle', 20)}Share your experience</a><p>A few quick questions. Skip any you are not sure about.</p></div>` : ''}
  </div>
</div>
<div class="profile-main">
  <section aria-labelledby="expect">
    <h2 id="expect" class="section-title">What to expect</h2>
    <p class="lead">${p.public_summary || leadSentence(lines, ev.source)}</p>
    <p class="muted">${how}${other.total_observations > 0 ? ` ${ev.source === 'official' ? 'Visitor reports' : 'Earlier visits by our team'} are shown separately under More detail.` : ''}</p>
    ${notes.length > 0 ? html`<div class="callout note"><span class="ico">${icon('info', 22)}</span><div><strong>Worth knowing</strong><ul>${notes.map((n) => html`<li>${noteText(n, ev.source)}</li>`)}</ul></div></div>` : ''}
  </section>
  ${known ? html`<section aria-labelledby="senses"><h2 id="senses" class="section-title">How it feels</h2>
    <ul class="rows">${mainThree.map(senseRow)}</ul>
    ${others.some((l) => l.known) ? html`<h3 class="small muted">And also</h3><ul class="rows quiet">${others.filter((l) => l.known).map(senseRow)}</ul>` : ''}
    <p class="fine">The five dots show which levels were recorded, from the lowest on the left to the highest on the right. Several filled dots mean visits differed. The words are the information; the dots only repeat it.</p>
  </section>` : ''}
  ${byBand ? html`<section aria-labelledby="bands"><h2 id="bands" class="section-title">By time of day${o.demo === true ? ' (simulated)' : ''}</h2>${byBand}<p class="fine">Number of ${ev.source === 'official' ? 'visits' : 'reports'} in brackets. A time of day with no ${ev.source === 'official' ? 'visits' : 'reports'} is left out, not assumed to be the same.</p></section>` : ''}
</div>
<aside class="profile-side" aria-label="Quiet space and facilities">
  ${refuge ? html`<div class="callout"><span class="ico">${icon('leaf', 22)}</span><div><strong>${refuge}</strong>${p.refuge_note ? html`<span class="muted">${p.refuge_note}</span>` : ''}</div></div>` : html`<div class="callout"><span class="ico">${icon('leaf', 22)}</span><div><strong>Quiet space not confirmed</strong><span class="muted">${p.refuge_note || 'We have not found whether this place has one.'}</span></div></div>`}
  <section class="sharebox" aria-labelledby="goodtoknow"><h2 id="goodtoknow">Good to know</h2>
    ${present.length > 0 ? html`<ul class="chipset">${present.map((f) => html`<li>${icon('check', 16)}${FACILITY_LABELS[f.facility]}</li>`)}</ul>` : html`<p>No facilities are confirmed yet.</p>`}
    ${unconfirmed > 0 ? html`<p class="small">${unconfirmed} not confirmed: that means nobody has checked, not that it is missing. The full list is under More detail.</p>` : ''}
  </section>
  <p class="small">${report}</p>
</aside>
<div class="profile-more">
  <h2 class="visually-hidden">More detail</h2>
  ${more('Scores and ratings', evidence.total_observations === 0
    ? html`<div class="empty"><p>No ratings are shown because nothing has been recorded for this place.</p></div>`
    : html`<p class="muted small">These summaries use ${o.demo === true ? 'simulated ' : ''}${srcName === 'Our team' ? 'visits by our team' : 'visitor reports'} from the last 365 days. ${o.demo === true ? 'Simulated team assessments and simulated visitor reports are never combined.' : 'Official and visitor information are never combined.'} A higher or lower number is not better or worse: it describes what was observed.</p>${CATEGORIES.map((def) => dimensionSection(def, evidence.overall[def.id], srcLabel))}`)}
  ${p.verification === 'official' || p.official_visits.length > 0 ? more(o.demo === true ? 'Simulated assessments' : 'Visits and assessments', visitsSection(p, o.demo === true)) : ''}
  ${more(o.demo === true ? 'Simulated visitor reports' : 'Visitor reports', communitySection(p, o.demo === true))}
  ${more('Facilities and quiet space', facilitiesSection(p))}
  ${more('About this information', html`<p>${o.demo ? 'In this demonstration every rating, report and assessment is simulated. The place, its address, summary, quiet space and facilities are real and come from the venue\'s own published information. ' : ''}${read ? 'Ratings come from recorded visits, and conditions change. The summary, quiet space and facilities for this place come from the venue\'s own published information, not from our visits.' : 'Descriptions come from recorded visits, not from the venue, and conditions change.'} Our team's visits are two separate assessments by trained assessors; visitor reports are checked by a moderator and are shown separately, never averaged together. <a href="/guide">How ratings work</a></p>
<dl class="facts">
  <dt>Last observed</dt><dd>${p.last_observed ? formatDateLong(p.last_observed) : 'No observation date yet'}</dd>
  ${p.official_reviewed_at ? html`<dt>Approved as assessed</dt><dd>${formatDateTimeAsDate(p.official_reviewed_at)}</dd>` : ''}
  <dt>Page updated</dt><dd>${formatDateTimeAsDate(p.last_updated)}</dd>
</dl>
<p>${report}</p>`)}
  <p class="disclaimer">This describes what was observed on recorded visits. It is not a promise about what you will find, and it is not advice about what suits you.</p>
</div>`;
}
