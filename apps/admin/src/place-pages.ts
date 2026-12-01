// Staff screens about places: the list, adding a place, a place's page (details, publishing, assessments), the facilities form
// and the official assessment form. The same plain-language, one-thing-at-a-time approach as the review screens.
import { ALWAYS_NOTED, ASSESSMENT_ENVIRONMENTS } from '../../../packages/shared/src/validation.ts';
import { CATEGORIES, FACILITY_IDS, FACILITY_LABELS, FRAMEWORK_VERSION, LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS, TIME_BAND_LABELS } from '../../../packages/shared/src/framework.ts';
import type { TimeBand } from '../../../packages/shared/src/framework.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { foldForSearch } from '../../../packages/shared/src/text.ts';
import { html, raw } from '../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../packages/shared/src/html.ts';
import { isUuid } from '../../../packages/shared/src/http.ts';
import { REASON_LABELS, hasRole } from '../../../packages/shared/src/staff.ts';
import * as store from './store.ts';
import type { Ctx } from './store.ts';
import { badge, chipRadios, crumbs, doneNotice, emptyState, fieldError, formStatus, niceDate, pageHead, placeStatusBadge, plural, reasonSelect, selectField, textArea, textField, versionField } from './ui.ts';

export interface Page {
  title: string;
  main: SafeHtml;
  status?: number;
}
interface Helpers {
  noAccess: () => Page;
  notFoundPage: () => Page;
}

const REASONS = REASON_LABELS as Readonly<Record<string, string>>;
const categoryOptions = LOCATION_CATEGORIES.map((k) => ({ value: k, label: LOCATION_CATEGORY_LABELS[k] }));
const bandWord = (b: string): string => (TIME_BAND_LABELS[b as TimeBand] ?? b).replace(/ \(.*\)$/, '').toLowerCase();
const num = (n: number | null): string => (n === null ? '' : String(n));
const FACILITY_CHOICES = [{ value: 'present', label: 'Yes' }, { value: 'absent', label: 'No' }, { value: 'unknown', label: 'Not sure' }];

// ---------------------------------------------------------------------------------------------
// Places list
// ---------------------------------------------------------------------------------------------

async function placesList(c: Ctx, url: URL): Promise<Page> {
  const moderator = hasRole(c.staff, 'moderator');
  const assess = url.searchParams.get('for') === 'assess';
  const status = ['published', 'draft', 'archived'].includes(url.searchParams.get('status') ?? '') ? (url.searchParams.get('status') as string) : '';
  const q = (url.searchParams.get('q') ?? '').slice(0, 80);
  const all = await store.listLocations(c, status || null);
  const needle = foldForSearch(q);
  const rows = all.filter((p) => (assess ? p.status !== 'archived' : true) && (needle === '' || foldForSearch(`${p.name} ${p.address}`).includes(needle)));
  return {
    title: assess ? 'Choose a place to assess' : 'Places',
    main: html`${pageHead(assess ? 'Choose a place to assess' : 'Places', moderator && !assess ? html`<a class="btn" href="/places/new">Add a place</a>` : undefined)}${doneNotice(url.searchParams.get('done'))}
<form method="get" action="/places" class="panel filter" role="search">
  <div class="field"><label for="q">Find a place</label><input type="text" id="q" name="q" value="${q}" autocomplete="off"></div>
  ${assess ? html`<input type="hidden" name="for" value="assess">` : html`<div class="field"><label for="s">Show</label><select id="s" name="status"><option value="">All places</option>${[['published', 'Public'], ['draft', 'Drafts'], ['archived', 'Archived']].map(([v, l]) => html`<option value="${v}"${v === status ? raw(' selected') : ''}>${l}</option>`)}</select></div>`}
  <button class="btn secondary" type="submit">Show places</button></form>
${rows.length === 0 ? emptyState('No places match.', moderator ? 'Try different words, or add the place.' : 'Try different words.') : html`<p class="muted">${plural(rows.length, 'place', 'places')}.</p><div class="table-scroll"><table><caption class="visually-hidden">Places</caption><thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Waiting for review</th><th scope="col">${assess ? 'Action' : 'Last changed'}</th></tr></thead><tbody>
${rows.map((p) => html`<tr><th scope="row"><a href="/places/${p.id}">${p.name}</a></th><td>${LOCATION_CATEGORY_LABELS[p.category as keyof typeof LOCATION_CATEGORY_LABELS] ?? p.category}</td><td>${placeStatusBadge(p.status, p.verification)}</td><td>${p.pending}</td><td>${assess ? html`<a class="btn secondary" href="/places/${p.id}/assess">Assess<span class="visually-hidden"> ${p.name}</span></a>` : niceDate(p.updated_at)}</td></tr>`)}
</tbody></table></div>`}`,
  };
}

// ---------------------------------------------------------------------------------------------
// Add a place
// ---------------------------------------------------------------------------------------------

function newPlace(c: Ctx): Page {
  if (!hasRole(c.staff, 'moderator')) return { title: 'No access', status: 403, main: html`${pageHead('You do not have access to this page')}<p>Adding places is for reviewers.</p>` };
  const b = c.config.city.bounds;
  return {
    title: 'Add a place',
    main: html`${crumbs([{ href: '/places', label: 'Places' }, { label: 'Add a place' }])}${pageHead('Add a place')}
<p class="lead">This adds a draft that only the team can see. You publish it later, once it has been checked.</p>
<form class="panel" data-api="/api/v1/locations" data-method="POST" data-next="/places/{id}" data-done="created">
  ${textField({ name: 'name', label: 'Name' })}
  ${textField({ name: 'address', label: 'Address' })}
  ${selectField({ name: 'category', label: 'Type of place', options: categoryOptions, value: 'other' })}
  ${textArea({ name: 'public_summary', label: 'Short description (optional)', help: 'One or two plain sentences visitors may read. Do not describe sensory conditions here: those come from assessments.', empty: 'omit' })}
  <fieldset><legend>Position on the map (optional for now)</legend>
    <p class="help">Use decimal degrees, for example 10.5123 and -29.4871. The place must be inside the area this map covers (longitude ${b.west} to ${b.east}, latitude ${b.south} to ${b.north}). A place cannot be published without a position.</p>
    <div class="pair">${textField({ name: 'coordinates.latitude', label: 'Latitude', kind: 'float', empty: 'null', id: 'n-lat' })}${textField({ name: 'coordinates.longitude', label: 'Longitude', kind: 'float', empty: 'null', id: 'n-lon' })}</div>${fieldError('coordinates')}
  </fieldset>
  <button class="btn" type="submit">Add the place</button>${formStatus()}
</form>`,
  };
}

// ---------------------------------------------------------------------------------------------
// A place
// ---------------------------------------------------------------------------------------------

async function placePage(c: Ctx, id: string, url: URL): Promise<Page | null> {
  const loc = await store.getLocation(c, id);
  if (!loc) return null;
  const moderator = hasRole(c.staff, 'moderator');
  const assessor = hasRole(c.staff, 'assessor');
  const official = await store.listOfficialForLocation(c, id);
  const community = await c.db.prepare("SELECT SUM(status = 'approved') AS approved, SUM(status = 'pending') AS pending FROM observations WHERE location_id = ? AND source = 'community'").bind(id).first<{ approved: number | null; pending: number | null }>();
  const f = c.config.flags;
  const archived = loc.status === 'archived';
  const here = `/places/${id}`;

  const eligible = official.filter((o) => o.status === 'approved' && o.framework_version === FRAMEWORK_VERSION && o.time_band !== 'unknown' && o.assessor_id !== c.staff.id);
  const pairChoices = eligible.map((o) => ({ value: o.id, label: `${niceDate(o.visit_date)}, ${bandWord(o.time_band)}` }));

  // ---- publishing -------------------------------------------------------------------------------------------------------
  let publishing: SafeHtml;
  if (!moderator) {
    publishing = html`<p>${placeStatusBadge(loc.status, loc.verification)}</p><p class="muted">Reviewers publish places.</p>`;
  } else if (archived) {
    publishing = html`<p>${placeStatusBadge(loc.status, loc.verification)}</p><p>This place is archived. It cannot be edited or shown. Nothing was deleted: its history is kept.</p>`;
  } else {
    const noPosition = loc.latitude === null || loc.longitude === null;
    const needPosition = noPosition ? html`<p class="notice warn" role="note"><strong>Add a position first.</strong> A place needs a position on the map before it can be published. Use “Details” below.</p>` : '';
    const communityForm =
      loc.status === 'draft' && loc.verification === 'community'
        ? f.communityLocations
          ? html`<h3>Publish as a community place</h3><p class="help">It will appear on the map and list with “no information yet” until visitors or assessors add experiences. It is not described as officially verified.</p>
<form data-api="/api/v1/locations/${loc.id}/publication" data-method="POST" data-next="${here}" data-done="published">${versionField(loc.version)}<input type="hidden" name="action" value="publish_community"><input type="hidden" name="reason_code" value="verified_location">
<label class="check"><input type="checkbox" name="confirm_verified" data-kind="bool"><span>I have checked that this place is real, open to the public, and that the address and position are right.</span></label>${fieldError('confirm_verified')}
<button class="btn" type="submit"${noPosition ? raw(' disabled') : ''}>Publish this place</button>${formStatus()}</form>`
          : html`<p class="muted">Publishing places that have not been officially assessed is switched off in this version of the service.</p>`
        : '';
    const officialForm =
      pairChoices.length >= 2
        ? html`<h3>${loc.status === 'published' && loc.verification === 'official' ? 'Re-confirm as officially verified' : loc.verification === 'official' ? 'Publish again as officially verified' : 'Make officially verified'}</h3>
<p class="help">Needs two approved team assessments on different days and at different times of day, and the partner’s approval. You cannot use an assessment you carried out yourself.</p>
<form data-api="/api/v1/locations/${loc.id}/publication" data-method="POST" data-next="${here}" data-done="official">${versionField(loc.version)}<input type="hidden" name="action" value="publish_official"><input type="hidden" name="reason_code" value="partner_approved">
${selectField({ name: 'observation_ids.0', label: 'First assessment', options: pairChoices, value: pairChoices[0]?.value ?? '', id: 'o-a' })}
${selectField({ name: 'observation_ids.1', label: 'Second assessment', options: pairChoices, value: pairChoices[1]?.value ?? '', id: 'o-b' })}${fieldError('observation_ids')}
<label class="check"><input type="checkbox" name="partner_approval_confirmed" data-kind="bool"><span>The partner has approved this place being shown as officially verified.</span></label>
${textField({ name: 'partner_reference', label: 'Partner’s reference', help: 'For example the email subject or approval number. It is saved with the approval.', id: 'o-ref' })}
${textArea({ name: 'exception_reason', label: 'If something was not rated in either assessment, say why that is fine (optional)', empty: 'omit', rows: 2, id: 'o-exc' })}
<button class="btn" type="submit"${noPosition ? raw(' disabled') : ''}>Make officially verified</button>${formStatus()}</form>`
        : html`<h3>Officially verified</h3><p class="muted">To make a place officially verified you need two approved team assessments from different days and different times of day, by assessors other than you. ${pairChoices.length === 0 ? 'None are available yet.' : 'One is available so far.'} ${assessor ? html`<a href="/places/${loc.id}/assess">Record an assessment</a>.` : ''}</p>`;
    const takeOff =
      loc.status === 'published'
        ? html`<details><summary>Take it off the public side…</summary><p>It disappears from the public pages straight away and goes back to being a draft. Nothing is deleted.</p>
<form data-api="/api/v1/locations/${loc.id}/publication" data-method="POST" data-next="${here}" data-done="unpublished">${versionField(loc.version)}<input type="hidden" name="action" value="unpublish">${reasonSelect('reason_code', 'Why?', ['maintenance', 'privacy', 'data_correction', 'other'], REASONS)}<button class="btn danger" type="submit">Take it off</button>${formStatus()}</form></details>`
        : '';
    const archive = html`<details><summary>Archive this place…</summary><p>Archiving hides the place for good and stops it being edited. Nothing is deleted, and its reports and history are kept. Use it for places that have closed.</p>
<form data-api="/api/v1/locations/${loc.id}/publication" data-method="POST" data-next="${here}" data-done="archived">${versionField(loc.version)}<input type="hidden" name="action" value="archive">${reasonSelect('reason_code', 'Why?', ['maintenance', 'privacy', 'duplicate', 'other'], REASONS)}<button class="btn danger" type="submit">Archive</button>${formStatus()}</form></details>`;
    publishing = html`<p>${placeStatusBadge(loc.status, loc.verification)} ${loc.status === 'draft' ? 'Only the team can see this place.' : 'People can see this place.'}</p>${needPosition}${communityForm}${officialForm}${takeOff}${archive}`;
  }

  // ---- details ----------------------------------------------------------------------------------------------------------
  const b = c.config.city.bounds;
  const details = !moderator || archived
    ? html`<dl class="kv"><dt>Address</dt><dd>${loc.address}</dd><dt>Type</dt><dd>${LOCATION_CATEGORY_LABELS[loc.category as keyof typeof LOCATION_CATEGORY_LABELS] ?? loc.category}</dd><dt>Position</dt><dd>${loc.latitude === null ? 'Not set' : `${loc.latitude}, ${loc.longitude}`}</dd><dt>Description</dt><dd>${loc.public_summary || 'None'}</dd></dl>`
    : html`${loc.verification === 'official' ? html`<p class="notice warn" role="note"><strong>This place is officially verified.</strong> Moving it or changing its type sends it back to draft, because the assessments were about the place as it was.</p>` : ''}
<form data-api="/api/v1/locations/${loc.id}" data-method="PATCH" data-next="${here}" data-done="saved">${versionField(loc.version)}
${textField({ name: 'name', label: 'Name', value: loc.name })}${textField({ name: 'address', label: 'Address', value: loc.address })}
${selectField({ name: 'category', label: 'Type of place', options: categoryOptions, value: loc.category })}
${selectField({ name: 'operational_status', label: 'Is it open?', options: [{ value: 'open', label: 'Open' }, { value: 'temporarily_closed', label: 'Temporarily closed' }, { value: 'unknown', label: 'Not sure' }], value: loc.operational_status })}
${textArea({ name: 'public_summary', label: 'Short description', value: loc.public_summary })}
<fieldset><legend>Position on the map</legend><p class="help">Decimal degrees. Inside longitude ${b.west} to ${b.east} and latitude ${b.south} to ${b.north}.</p><div class="pair">${textField({ name: 'coordinates.latitude', label: 'Latitude', value: num(loc.latitude), kind: 'float', empty: 'omit', id: 'd-lat' })}${textField({ name: 'coordinates.longitude', label: 'Longitude', value: num(loc.longitude), kind: 'float', empty: 'omit', id: 'd-lon' })}</div>${fieldError('coordinates')}</fieldset>
<button class="btn" type="submit">Save changes</button>${formStatus()}</form>`;

  const rows = official.map((o) => html`<tr><td>${niceDate(o.visit_date)}, ${bandWord(o.time_band)}</td><td>${o.status === 'approved' ? badge('Approved', 'good') : badge('Waiting for review', 'attention')}</td><td>${o.assessor_id === c.staff.id ? 'You' : 'A colleague'}</td><td>${store.canSeeObservation(c, o) ? html`<a href="/review/contributions/${o.id}">Open<span class="visually-hidden"> assessment of ${niceDate(o.visit_date)}</span></a>` : ''}</td></tr>`);

  return {
    title: loc.name,
    main: html`${crumbs([{ href: '/places', label: 'Places' }, { label: loc.name }])}${pageHead(loc.name, placeStatusBadge(loc.status, loc.verification))}${doneNotice(url.searchParams.get('done'))}
<section class="panel" aria-labelledby="pub"><h2 id="pub">${moderator ? 'Publishing' : 'Status'}</h2>${publishing}</section>
<section class="panel" aria-labelledby="det"><h2 id="det">Details</h2>${details}</section>
<section class="panel" aria-labelledby="fac"><h2 id="fac">Facilities and quiet space</h2>
<p>${loc.refuge_status === 'present' ? 'A quiet space is recorded.' : loc.refuge_status === 'absent' ? 'No quiet space is recorded.' : 'Not yet known whether there is a quiet space.'}</p>
${moderator && !archived ? html`<p><a class="btn secondary" href="/places/${loc.id}/facilities">Update facilities and quiet space</a></p>` : ''}</section>
<section class="panel" aria-labelledby="ass"><h2 id="ass">Team assessments</h2>
${official.length === 0 ? html`<p class="muted">None yet.</p>` : html`<div class="table-scroll"><table><caption class="visually-hidden">Team assessments of this place</caption><thead><tr><th scope="col">Visit</th><th scope="col">Status</th><th scope="col">Carried out by</th><th scope="col">Open</th></tr></thead><tbody>${rows}</tbody></table></div>`}
${assessor && !archived ? html`<p><a class="btn" href="/places/${loc.id}/assess">Record a new assessment</a></p>` : ''}</section>
${moderator ? html`<section class="panel" aria-labelledby="vis"><h2 id="vis">Experiences from visitors</h2><p>${plural(Number(community?.approved ?? 0), 'approved experience', 'approved experiences')}, ${Number(community?.pending ?? 0)} waiting. ${Number(community?.pending ?? 0) > 0 ? html`<a href="/review/contributions">Review what is waiting</a>.` : ''}</p></section>` : ''}`,
  };
}

// ---------------------------------------------------------------------------------------------
// Facilities and quiet space
// ---------------------------------------------------------------------------------------------

async function facilitiesPage(c: Ctx, id: string, h: Helpers): Promise<Page | null> {
  if (!hasRole(c.staff, 'moderator')) return h.noAccess();
  const loc = await store.getLocation(c, id);
  if (!loc) return null;
  if (loc.status === 'archived') return { title: loc.name, main: html`${pageHead(loc.name)}<p>This place is archived and cannot be edited.</p>` };
  const rows = await store.getFacilities(c, id);
  const today = localDateInZone(c.now, c.config.city.timeZone);
  const checked = (idp: string, value: string): SafeHtml => textField({ name: `${idp}.verified_on`, label: 'Checked on', type: 'date', value, empty: 'null', id: `${idp.replaceAll('.', '-')}-on` });
  return {
    title: `Facilities: ${loc.name}`,
    main: html`${crumbs([{ href: '/places', label: 'Places' }, { href: `/places/${loc.id}`, label: loc.name }, { label: 'Facilities' }])}${pageHead('Facilities and quiet space')}
<p class="lead">Say what you know. Choose “Not sure” when you have not checked: it is better than guessing, and visitors see it as “not yet known”.</p>
<form data-api="/api/v1/locations/${loc.id}/facilities" data-method="PUT" data-next="/places/${loc.id}" data-done="facilities">${versionField(loc.version)}
<div class="panel"><h2>Quiet space</h2>
${chipRadios({ name: 'refuge.status', legend: 'Is there somewhere quiet to go?', options: FACILITY_CHOICES, value: loc.refuge_status, idPrefix: 'refuge' })}
${textField({ name: 'refuge.note', label: 'Where is it, and how do people get there?', value: loc.refuge_note })}
${checked('refuge', loc.refuge_verified_on ?? '')}</div>
<div class="panel"><h2>Facilities</h2>${rows.map((r) => html`<fieldset class="fac-row" data-checked-row data-today="${today}"><legend>${FACILITY_LABELS[r.facility]}</legend>
${chipRadios({ name: `facilities.${r.facility}.status`, legend: FACILITY_LABELS[r.facility], hideLegend: true, options: FACILITY_CHOICES, value: r.status, idPrefix: `fac-${r.facility}` })}
${textField({ name: `facilities.${r.facility}.detail`, label: 'Detail (optional)', value: r.detail, id: `fac-${r.facility}-detail` })}
${checked(`facilities.${r.facility}`, r.verified_on ?? '')}
<input type="hidden" name="facilities.${r.facility}.source_note" value="${r.source_note ?? ''}" data-empty="null"></fieldset>`)}</div>
<button class="btn" type="submit">Save facilities</button>${formStatus()}</form>`,
  };
}

// ---------------------------------------------------------------------------------------------
// Record an official assessment
// ---------------------------------------------------------------------------------------------

async function assessPage(c: Ctx, id: string, h: Helpers): Promise<Page | null> {
  if (!hasRole(c.staff, 'assessor')) return h.noAccess();
  const loc = await store.getLocation(c, id);
  if (!loc) return null;
  if (loc.status === 'archived') return { title: loc.name, main: html`${pageHead(loc.name)}<p>This place is archived.</p>` };
  const today = localDateInZone(c.now, c.config.city.timeZone);
  const bands = (['morning', 'midday', 'afternoon', 'evening', 'late'] as const).map((b) => ({ value: b, label: TIME_BAND_LABELS[b] }));
  const env = ASSESSMENT_ENVIRONMENTS.map((e) => ({ value: e, label: e === 'indoor' ? 'Indoors' : e === 'part_outdoor' ? 'Partly outdoors' : 'Outdoors' }));
  const scale = [{ value: '', label: 'Not assessed' }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))];
  return {
    title: `Assess ${loc.name}`,
    main: html`${crumbs([{ href: '/places', label: 'Places' }, { href: `/places/${loc.id}`, label: loc.name }, { label: 'Record an assessment' }])}${pageHead('Record an assessment')}
<p class="lead">Record what you saw on one visit to <strong>${loc.name}</strong>. A colleague checks it before it counts. Rate only what you actually observed; choose “Not assessed” for anything you did not.</p>
<form data-api="/api/v1/locations/${loc.id}/official-observations" data-ensure="notes" data-method="POST" data-next="/places/${loc.id}" data-done="assessment">
<input type="hidden" name="mode" value="detailed"><input type="hidden" name="framework_version" value="${FRAMEWORK_VERSION}">
<div class="panel"><h2>The visit</h2>
${textField({ name: 'visit_date', label: 'Date of the visit', type: 'date', value: today })}
${chipRadios({ name: 'time_band', legend: 'Time of day', options: bands, value: '', idPrefix: 'band' })}
${chipRadios({ name: 'environment', legend: 'Where were you?', options: env, value: 'indoor', idPrefix: 'env' })}
<div data-weather-when>${textField({ name: 'weather', label: 'Weather', help: 'For example: dry and mild, light rain.', empty: 'omit' })}</div>
${textField({ name: 'unusual_conditions', label: 'Anything unusual?', help: 'Such as building work, an event or a closure. Write “None” if there was nothing.' })}</div>
<h2>What you observed</h2>
${CATEGORIES.map((cat) => html`<fieldset class="assess-cat"><legend>${cat.label}</legend>
<details><summary>What the numbers mean</summary><dl>${([1, 2, 3, 4, 5] as const).map((n) => html`<dt>${n}</dt><dd>${cat.anchors[n]}</dd>`)}</dl></details>
${chipRadios({ name: `ratings.${cat.id}`, legend: `${cat.label} rating`, hideLegend: true, options: scale, value: '', kind: 'int', idPrefix: `rate-${cat.id}` })}
<div data-note-for="${cat.id}" hidden>${textArea({ name: `notes.${cat.id}`, label: 'What you saw or measured', help: ALWAYS_NOTED.includes(cat.id) ? 'Needed for this one, whatever you rate it.' : 'Needed if you rate this 4 or 5; helpful otherwise.', empty: 'omit', rows: 2 })}</div></fieldset>`)}
<h2>Facilities you checked</h2>
${FACILITY_IDS.map((fid) => chipRadios({ name: `facilities.${fid}`, legend: FACILITY_LABELS[fid], options: FACILITY_CHOICES, value: 'unknown', idPrefix: `af-${fid}` }))}
<div class="panel">${textArea({ name: 'general_note', label: 'Anything else for the reviewer? (optional)', help: 'Private. Not shown to the public.', empty: 'omit' })}</div>
<button class="btn" type="submit">Save assessment</button>${formStatus()}</form>`,
  };
}

// ---------------------------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------------------------

export async function handlePlacePages(c: Ctx, path: string, url: URL, h: Helpers): Promise<Page | null> {
  if (path === '/places') return placesList(c, url);
  if (path === '/places/new') return newPlace(c);
  const m = /^\/places\/([^/]+)(?:\/(facilities|assess))?$/.exec(path);
  if (!m) return null;
  const id = m[1] as string;
  if (!isUuid(id)) return h.notFoundPage();
  const page = m[2] === 'facilities' ? await facilitiesPage(c, id, h) : m[2] === 'assess' ? await assessPage(c, id, h) : await placePage(c, id, url);
  return page ?? h.notFoundPage();
}
