// The staff interface: server-rendered pages (GET only, never a state change) enhanced by one small script that sends the
// forms to the JSON API. Every screen says what will happen in plain words. Moderator-only screens answer 403 to assessors.
import { CATEGORIES, FACILITY_IDS, FACILITY_LABELS, LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS, TIME_BAND_LABELS } from '../../../packages/shared/src/framework.ts';
import type { TimeBand } from '../../../packages/shared/src/framework.ts';
import { html, raw } from '../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../packages/shared/src/html.ts';
import { isUuid, securityHeaders } from '../../../packages/shared/src/http.ts';
import { DUPLICATE_TEXT } from '../../../packages/shared/src/official.ts';
import { REASON_LABELS, REJECT_REASONS, hasRole, parseAllowlist } from '../../../packages/shared/src/staff.ts';
import { receiptFor } from '../../../packages/shared/src/intake.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { observationView } from './api.ts';
import { handlePlacePages } from './place-pages.ts';
import type { Page } from './place-pages.ts';
import * as store from './store.ts';
import type { Ctx, QueueItem } from './store.ts';
import { badge, crumbs, doneNotice, emptyState, formStatus, niceDate, niceDateTime, pageHead, plural, reasonSelect, selectField, shell, textArea, textField, versionField } from './ui.ts';

const REASONS = REASON_LABELS as Readonly<Record<string, string>>;
const html200 = (body: string, requestId: string, status = 200): Response => new Response(body, { status, headers: securityHeaders({ requestId, contentType: 'text/html; charset=utf-8' }) });

// ---------------------------------------------------------------------------------------------
// Sign-in for the local preview only (the real service uses the organisation's Cloudflare Access sign-in page)
// ---------------------------------------------------------------------------------------------

const ROLE_WORDS: Record<string, string> = { moderator: 'Reviewer: checks what visitors send, adds places, makes places public', assessor: 'Assessor: records official assessments of places' };

export function signInPage(env: Record<string, unknown>, requestId: string): Response {
  const allow = parseAllowlist(env['STAFF_ALLOWLIST_JSON']);
  const people = allow.ok ? [...allow.list.entries()] : [];
  const body = html`<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview sign-in | Tyne &amp; Sense team area</title>
<meta name="robots" content="noindex, nofollow">
<style>
:root { color-scheme: light dark; --page: #F5F3EC; --surface: #FCFBF7; --text: #243630; --muted: #475A53; --accent: #214C46; --on-accent: #FCFBF7; --border: #6C7F77; --focus: #1B4F91; }
@media (prefers-color-scheme: dark) { :root { --page: #0F1A17; --surface: #16231F; --text: #E7EEE9; --muted: #A9BBB2; --accent: #A9C8B7; --on-accent: #0F1A17; --border: #7F968C; --focus: #8DB8F0; } }
body { margin: 0; background: var(--page); color: var(--text); font: 1.125rem/1.6 "Atkinson Hyperlegible", system-ui, sans-serif; }
main { max-width: 40rem; margin: 0 auto; padding: 2rem 1rem 4rem; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 .75rem; }
p { margin: 0 0 1rem; }
.note { border: 2px solid var(--border); border-radius: 10px; padding: .75rem 1rem; background: var(--surface); }
ul { list-style: none; padding: 0; margin: 1.5rem 0 0; display: grid; gap: .75rem; }
li { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 1rem 1.25rem; }
li p { margin: 0 0 .75rem; color: var(--muted); font-size: 1rem; }
button { font: inherit; font-weight: 700; min-height: 3rem; padding: .5rem 1.5rem; border-radius: 10px; border: 2px solid var(--accent); background: var(--accent); color: var(--on-accent); cursor: pointer; }
button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
</style>
</head>
<body>
<main id="main">
<h1>Team area: preview sign-in</h1>
<p class="note"><strong>This is a local preview.</strong> The people below are made up. In the real service, you sign in with your organisation account and this page does not exist.</p>
<p>Choose who to sign in as:</p>
<ul>${people.map(([email, roles]) => html`<li><p><strong>${email}</strong><br>${roles.map((r) => ROLE_WORDS[r] ?? r).join('. ')}.</p><form method="post" action="/__test/login"><input type="hidden" name="who" value="${email}"><button type="submit">Sign in as ${email.split('@')[0] ?? email}</button></form></li>`)}</ul>
</main>
</body>
</html>
`;
  return html200(body.toString(), requestId, 401);
}

// ---------------------------------------------------------------------------------------------
// Small renderers
// ---------------------------------------------------------------------------------------------

const noAccess = (): Page => ({ status: 403, title: 'No access', main: html`${pageHead('You do not have access to this page')}<p>This page is for reviewers. If you need it, ask the person who manages the team list.</p><p><a class="btn secondary" href="/">Back to your to-do list</a></p>` });
const notFoundPage = (): Page => ({ status: 404, title: 'Not found', main: html`${pageHead('We could not find that')}<p>It may have been removed, or the link may be wrong.</p><p><a class="btn secondary" href="/">Back to your to-do list</a></p>` });
const problem = (message: string): Page => ({ status: 400, title: 'Problem', main: html`${pageHead('Something is not right')}<p>${message}</p><p><a class="btn secondary" href="/">Back to your to-do list</a></p>` });

const SOURCE_WORDS: Record<string, string> = { community: 'Visitor experience', official: 'Team assessment' };
const bandWord = (b: string): string => (TIME_BAND_LABELS[b as TimeBand] ?? b).replace(/ \(.*\)$/, '').toLowerCase();

function ratedList(ratings: Record<string, number | null>, notes: Record<string, unknown>): SafeHtml {
  return html`<ul class="rated">${CATEGORIES.map((cat) => {
    const r = ratings[cat.id];
    if (r === null || r === undefined) return html`<li class="unrated"><span class="what">${cat.label}</span><span>Not rated</span></li>`;
    const note = notes[cat.id];
    return html`<li><span class="what">${cat.label}</span><span>${r} of 5: ${cat.anchors[r as 1 | 2 | 3 | 4 | 5]}</span>${typeof note === 'string' && note !== '' ? html`<p class="note">Source note: ${note}</p>` : ''}</li>`;
  })}</ul>`;
}

function facilitiesList(f: Record<string, unknown>): SafeHtml {
  const known = FACILITY_IDS.filter((id) => f[id] === 'present' || f[id] === 'absent');
  return known.length === 0 ? html`<p class="muted">No facilities mentioned.</p>` : html`<ul>${known.map((id) => html`<li>${FACILITY_LABELS[id]}: ${f[id] === 'present' ? 'present' : 'not available'}</li>`)}</ul>`;
}

// ---------------------------------------------------------------------------------------------
// To do (dashboard)
// ---------------------------------------------------------------------------------------------

const todoCard = (href: string, count: number, what: string, hint: string): SafeHtml =>
  html`<li><a class="todo-card${count === 0 ? ' zero' : ''}" href="${href}"><span class="count">${count}</span><span class="what">${what}</span><span class="hint">${hint}</span></a></li>`;

async function dashboard(c: Ctx, url: URL): Promise<Page> {
  const moderator = hasRole(c.staff, 'moderator');
  const settings = await store.getSettings(c);
  const sharing = !c.config.flags.contributions ? 'Switched off in this version of the service.' : settings.paused ? 'Paused. Visitors cannot send anything new.' : 'Open. Visitors can share experiences.';
  let cards: SafeHtml;
  if (moderator) {
    const n = await store.queueCounts(c);
    cards = html`<ul class="todo-grid">
      ${todoCard('/review/contributions', n.observations + n.official, 'To check', `${plural(n.observations, 'visitor experience', 'visitor experiences')}, ${plural(n.official, 'team assessment', 'team assessments')}`)}
      ${todoCard('/review/suggestions', n.suggestions, 'Suggested places', 'People asking us to add a place')}
      ${todoCard('/review/corrections', n.corrections, 'Corrections', 'People telling us something is wrong')}
    </ul>`;
  } else {
    const mine = await store.listQueue(c, 'observation', 'pending', null, 1);
    cards = html`<ul class="todo-grid">${todoCard('/review/contributions', mine.ok ? mine.total : 0, 'Your assessments', 'Waiting for a colleague to review')}</ul>`;
  }
  return {
    title: 'To do',
    main: html`${pageHead('What needs doing')}${doneNotice(url.searchParams.get('done'))}
${cards}
<section class="panel" aria-labelledby="quick"><h2 id="quick">Quick actions</h2>
  <div class="actions">
    <a class="btn" href="/places">Find a place</a>
    ${moderator ? html`<a class="btn secondary" href="/places/new">Add a place</a>` : ''}
    ${hasRole(c.staff, 'assessor') ? html`<a class="btn secondary" href="/places?for=assess">Record an assessment</a>` : ''}
    ${moderator ? html`<a class="btn secondary" href="/data">Download data</a>` : ''}
  </div>
</section>
<section class="panel" aria-labelledby="sharing"><h2 id="sharing">Visitor sharing</h2><p>${sharing}</p>${moderator ? html`<p><a href="/data">Pause or open sharing</a></p>` : ''}</section>`,
  };
}

// ---------------------------------------------------------------------------------------------
// Review queues
// ---------------------------------------------------------------------------------------------

type Kind = 'observation' | 'suggestion' | 'correction';
const KIND_PATH: Record<Kind, string> = { observation: 'contributions', suggestion: 'suggestions', correction: 'corrections' };
const KIND_TITLE: Record<Kind, string> = { observation: 'To check', suggestion: 'Suggested places', correction: 'Corrections' };
const STATUS_WORDS: Record<string, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };

async function queuePage(c: Ctx, kind: Kind, url: URL): Promise<Page> {
  const moderator = hasRole(c.staff, 'moderator');
  if (!moderator && kind !== 'observation') return noAccess();
  const status = ['pending', 'approved', 'rejected', 'withdrawn'].includes(url.searchParams.get('status') ?? '') ? (url.searchParams.get('status') as string) : 'pending';
  const r = await store.listQueue(c, kind, status, url.searchParams.get('cursor'), 25);
  if (!r.ok) return r.status === 403 ? noAccess() : problem(r.message);
  const counts = moderator ? await store.queueCounts(c) : null;
  const tab = (k: Kind, label: string, n: number | null): SafeHtml => html`<li><a href="/review/${KIND_PATH[k]}"${k === kind ? raw(' aria-current="page"') : ''}>${label}${n === null ? '' : html` <span class="badge">${n}</span>`}</a></li>`;
  const statuses = (kind === 'observation' ? ['pending', 'approved', 'rejected', 'withdrawn'] : ['pending', 'approved', 'rejected']).map((s) => html`<li><a href="/review/${KIND_PATH[kind]}?status=${s}"${s === status ? raw(' aria-current="page"') : ''}>${STATUS_WORDS[s]}</a></li>`);
  const item = (i: QueueItem): SafeHtml => html`<li><div><p class="title">${i.title}</p><p class="meta">${i.source ? html`${badge(SOURCE_WORDS[i.source] ?? i.source, i.source === 'official' ? 'good' : '')} ` : ''}${i.summary}. Received ${niceDate(i.created_at)}.</p></div><a class="btn secondary" href="/review/${KIND_PATH[kind]}/${i.id}">${status === 'pending' ? 'Review' : 'Open'}<span class="visually-hidden">: ${i.title}</span></a></li>`;
  const more = r.next ? html`<p class="more-link"><a class="btn secondary" href="/review/${KIND_PATH[kind]}?status=${status}&cursor=${r.next}">Show more</a></p>` : '';
  return {
    title: KIND_TITLE[kind],
    main: html`${pageHead(KIND_TITLE[kind])}${doneNotice(url.searchParams.get('done'))}
${moderator && counts ? html`<ul class="tabs" aria-label="What to review">${tab('observation', 'Experiences and assessments', counts.observations + counts.official)}${tab('suggestion', 'Suggested places', counts.suggestions)}${tab('correction', 'Corrections', counts.corrections)}</ul>` : ''}
<ul class="tabs" aria-label="Show">${statuses}</ul>
${r.items.length === 0 ? emptyState(status === 'pending' ? 'Nothing is waiting.' : 'Nothing here.', status === 'pending' ? 'When something arrives it will appear here. You do not need to check more than once or twice a week.' : 'There are no items with this status.') : html`<p class="muted">${plural(r.total, 'item', 'items')}. Oldest first.</p><ul class="queue">${r.items.map(item)}</ul>${more}`}`,
  };
}

// ---- A visitor experience or team assessment -------------------------------------------------------------------

async function observationPage(c: Ctx, id: string, url: URL): Promise<Page> {
  const o = await store.getObservation(c, id);
  if (!o) return notFoundPage();
  if (!store.canSeeObservation(c, o)) return noAccess();
  const loc = await store.getLocation(c, o.location_id);
  const ctx = await store.observationContext(c, o);
  const v = observationView(o);
  const mine = o.assessor_id === c.staff.id;
  const moderator = hasRole(c.staff, 'moderator');
  const official = o.source === 'official';
  const back = `/review/contributions`;

  const check = html`<ul><li>Is it about this place, and about what happened, not about people?</li><li>Is there any personal information in the notes, such as names or phone numbers?</li><li>Does it look like spam, a joke or a copy of another report?</li></ul>`;

  let decide: SafeHtml;
  if (o.status === 'pending' && mine) {
    decide = html`<div class="panel decide"><h2>Waiting for a colleague</h2><p>You carried out this assessment, so you cannot approve it yourself. A colleague who is a reviewer needs to check it. It does not count until they do.</p></div>`;
  } else if (o.status === 'pending' && moderator) {
    decide = html`<div class="panel decide"><h2>Your decision</h2>
<h3>Before you approve</h3>${check}
<form data-api="/api/v1/queue/observation/${o.id}/decision" data-method="POST" data-next="${back}" data-done="approved">
  ${versionField(o.version)}<input type="hidden" name="decision" value="approve"><input type="hidden" name="reason_code" value="valid_observation">
  ${official ? textArea({ name: 'public_note', label: 'A short public note (optional)', help: 'One neutral sentence visitors will read on the place page, for example: “Quieter in the reading room than near the entrance.”', empty: 'omit', rows: 3 }) : ''}
  <button class="btn" type="submit">Approve</button>
  ${formStatus()}
</form>
<details><summary>Reject instead</summary>
<form data-api="/api/v1/queue/observation/${o.id}/decision" data-method="POST" data-next="${back}" data-done="rejected">
  ${versionField(o.version)}<input type="hidden" name="decision" value="reject">
  ${reasonSelect('reason_code', 'Why?', REJECT_REASONS, REASONS)}
  <button class="btn danger" type="submit">Reject</button>
  ${formStatus()}
</form></details></div>`;
  } else if (o.status === 'approved' && moderator) {
    decide = html`<div class="panel decide"><h2>This is approved</h2><p>It is counted on the public page${loc?.status === 'published' ? '' : ' once the place is published'}.</p>
<button type="button" class="btn secondary js-only" data-reveal="withdraw-panel">Withdraw it…</button>
<div id="withdraw-panel" ${raw('hidden')}>
<p>Withdrawing removes it from the public page straight away.${official ? ' If it was one of the two assessments that made the place official, the place goes back to draft.' : ''}</p>
<form data-api="/api/v1/queue/observation/${o.id}/withdraw" data-method="POST" data-next="${back}" data-done="withdrawn">
  ${versionField(o.version)}${reasonSelect('reason_code', 'Why?', ['personal_data', 'privacy', 'data_correction', 'duplicate', 'other'], REASONS)}
  <button class="btn danger" type="submit">Withdraw</button>${formStatus()}
</form></div></div>`;
  } else {
    decide = html`<div class="panel decide"><h2>Status: ${STATUS_WORDS[o.status] ?? o.status}</h2><p>Nothing more to do here.</p></div>`;
  }

  return {
    title: `${SOURCE_WORDS[o.source] ?? 'Report'}: ${loc?.name ?? 'place'}`,
    main: html`${crumbs([{ href: '/', label: 'To do' }, { href: back, label: 'To check' }, { label: loc?.name ?? 'Report' }])}${pageHead(`${SOURCE_WORDS[o.source] ?? 'Report'}`, badge(STATUS_WORDS[o.status] ?? o.status, o.status === 'approved' ? 'good' : o.status === 'pending' ? 'attention' : ''))}
${doneNotice(url.searchParams.get('done'))}
<div class="review"><div>
<section class="panel"><h2>About</h2><dl class="kv">
<dt>Place</dt><dd>${loc ? html`<a href="/places/${loc.id}">${loc.name}</a>` : 'Unknown'}</dd>
<dt>Visit</dt><dd>${niceDate(o.visit_date)}, ${bandWord(o.time_band)}</dd>
<dt>Received</dt><dd>${niceDateTime(o.created_at)}</dd>
<dt>Reference</dt><dd>${receiptFor(o.id)}</dd>
${official ? html`<dt>Setting</dt><dd>${v.environment === 'indoor' ? 'Indoors' : v.environment === 'part_outdoor' ? 'Partly outdoors' : v.environment === 'outdoor' ? 'Outdoors' : 'Not recorded'}${o.weather ? html`, ${o.weather}` : ''}</dd><dt>Unusual conditions</dt><dd>${o.unusual_conditions || 'None recorded'}</dd><dt>Carried out by</dt><dd>${mine ? 'You' : 'A colleague'}</dd>` : ''}
<dt>Already on this place</dt><dd>${plural(ctx.approvedOfficial, 'approved team assessment', 'approved team assessments')} and ${plural(ctx.approvedCommunity, 'approved visitor experience', 'approved visitor experiences')}${ctx.sameDay > 0 ? html`. <strong>${plural(ctx.sameDay, 'other report', 'other reports')} for the same day.</strong>` : ''}</dd>
</dl></section>
<section class="panel"><h2>What was recorded</h2>${ratedList(v.ratings as Record<string, number | null>, v.notes)}<h3>Facilities mentioned</h3>${facilitiesList(v.facilities)}
${o.general_note ? html`<h3>${official ? 'General note' : 'Their own words'}</h3><p class="private-text">${o.general_note}</p><p class="help">This text is private. It is never shown to the public.</p>` : ''}
${o.public_note ? html`<h3>Public note</h3><p>${o.public_note}</p>` : ''}</section>
</div>${decide}</div>`,
  };
}

// ---- A suggested place -------------------------------------------------------------------------------------------

async function suggestionPage(c: Ctx, id: string, url: URL): Promise<Page> {
  if (!hasRole(c.staff, 'moderator')) return noAccess();
  const s = await store.getSuggestion(c, id);
  if (!s) return notFoundPage();
  const dups = await store.suggestionDuplicates(c, s);
  const places = await store.listLocations(c, null);
  const back = '/review/suggestions';
  const categories = LOCATION_CATEGORIES.map((k) => ({ value: k, label: LOCATION_CATEGORY_LABELS[k] }));
  const first = dups.map((d) => d.place.id);
  const options = [...places.filter((p) => first.includes(p.id)), ...places.filter((p) => !first.includes(p.id) && p.status !== 'archived')].map((p) => ({ value: p.id, label: `${p.name}, ${p.address}` }));
  const pending = s.status === 'pending';
  const decide = !pending
    ? html`<div class="panel decide"><h2>Status: ${STATUS_WORDS[s.status] ?? s.status}</h2>${s.resulting_location_id ? html`<p><a href="/places/${s.resulting_location_id}">Open the place</a></p>` : ''}</div>`
    : html`<div class="panel decide"><h2>Your decision</h2>
<h3>Add it as a new place</h3><p class="help">This creates a draft that only the team can see. You then check the details, add facilities and publish it when you are ready.</p>
<form data-api="/api/v1/queue/suggestion/${s.id}/decision" data-method="POST" data-next="/places/{id}" data-done="created">
  ${versionField(s.version)}<input type="hidden" name="decision" value="approve"><input type="hidden" name="reason_code" value="verified_location">
  ${textField({ name: 'place.name', label: 'Name', value: s.name, id: 'a-name' })}
  ${textField({ name: 'place.address', label: 'Address', value: s.address, id: 'a-address' })}
  ${selectField({ name: 'place.category', label: 'Type of place', options: categories, value: s.category, id: 'a-category' })}
  <div class="pair">${textField({ name: 'place.coordinates.longitude', label: 'Longitude', value: s.longitude === null ? '' : String(s.longitude), kind: 'float', empty: 'null', id: 'a-lon' })}${textField({ name: 'place.coordinates.latitude', label: 'Latitude', value: s.latitude === null ? '' : String(s.latitude), kind: 'float', empty: 'null', id: 'a-lat' })}</div>
  <p class="help">A place needs a position before it can be published. You can add it later.</p>
  <button class="btn" type="submit">Add as a draft place</button>${formStatus()}
</form>
<h3>Or: it is a place we already have</h3>
<form data-api="/api/v1/queue/suggestion/${s.id}/decision" data-method="POST" data-next="${back}" data-done="decided">
  ${versionField(s.version)}<input type="hidden" name="decision" value="approve"><input type="hidden" name="reason_code" value="duplicate">
  ${selectField({ name: 'existing_location_id', label: 'Which place?', options, placeholder: 'Choose a place', id: 'b-existing' })}
  <button class="btn secondary" type="submit">Mark as already covered</button>${formStatus()}
</form>
<details><summary>Reject it</summary>
<form data-api="/api/v1/queue/suggestion/${s.id}/decision" data-method="POST" data-next="${back}" data-done="rejected">
  ${versionField(s.version)}<input type="hidden" name="decision" value="reject">
  ${reasonSelect('reason_code', 'Why?', REJECT_REASONS, REASONS)}
  <button class="btn danger" type="submit">Reject</button>${formStatus()}
</form></details></div>`;
  return {
    title: `Suggested place: ${s.name}`,
    main: html`${crumbs([{ href: '/', label: 'To do' }, { href: back, label: 'Suggested places' }, { label: s.name }])}${pageHead('Suggested place', badge(STATUS_WORDS[s.status] ?? s.status, pending ? 'attention' : ''))}${doneNotice(url.searchParams.get('done'))}
<div class="review"><div>
<section class="panel"><h2>What they suggested</h2><dl class="kv"><dt>Name</dt><dd>${s.name}</dd><dt>Address</dt><dd>${s.address}</dd><dt>Type</dt><dd>${LOCATION_CATEGORY_LABELS[s.category as keyof typeof LOCATION_CATEGORY_LABELS] ?? s.category}</dd><dt>Position</dt><dd>${s.latitude === null ? 'Not given' : `${s.latitude}, ${s.longitude}`}</dd><dt>Received</dt><dd>${niceDateTime(s.created_at)}</dd></dl>
${s.note ? html`<h3>Their note</h3><p class="private-text">${s.note}</p><p class="help">Private. Check it for personal information before you act on it.</p>` : ''}</section>
<section class="panel"><h2>Might we already have it?</h2>${dups.length === 0 ? html`<p>No place with the same name or address, or of the same type close by.</p>` : html`<ul>${dups.map((d) => html`<li><a href="/places/${d.place.id}">${d.place.name}</a>, ${d.place.address}. <strong>${DUPLICATE_TEXT[d.reason]}.</strong></li>`)}</ul>`}</section>
</div>${decide}</div>`,
  };
}

// ---- A correction -----------------------------------------------------------------------------------------------

const FIELD_WORDS: Record<string, string> = { address: 'The address', coordinates: 'Where it is on the map', closure: 'It has closed or moved', facility: 'A facility', sensory: 'The sensory information', privacy: 'A privacy concern', other: 'Something else' };

async function correctionPage(c: Ctx, id: string, url: URL): Promise<Page> {
  if (!hasRole(c.staff, 'moderator')) return noAccess();
  const k = await store.getCorrection(c, id);
  if (!k) return notFoundPage();
  const back = '/review/corrections';
  const pending = k.status === 'pending';
  const urgent = k.field === 'privacy';
  const decide = !pending
    ? html`<div class="panel decide"><h2>Status: ${STATUS_WORDS[k.status] ?? k.status}</h2></div>`
    : html`<div class="panel decide"><h2>Your decision</h2>
<p>Nothing changes by itself. If the person is right, change the place first, then mark this as dealt with.</p>
<p><a class="btn secondary" href="/places/${k.location_id}">Open the place</a></p>
<form data-api="/api/v1/queue/correction/${k.id}/decision" data-method="POST" data-next="${back}" data-done="decided">
  ${versionField(k.version)}<input type="hidden" name="decision" value="approve"><input type="hidden" name="reason_code" value="correction_resolved">
  <button class="btn" type="submit">Mark as dealt with</button>${formStatus()}
</form>
<details><summary>Decline it</summary>
<form data-api="/api/v1/queue/correction/${k.id}/decision" data-method="POST" data-next="${back}" data-done="rejected">
  ${versionField(k.version)}<input type="hidden" name="decision" value="reject">
  ${reasonSelect('reason_code', 'Why?', REJECT_REASONS, REASONS)}
  <button class="btn danger" type="submit">Decline</button>${formStatus()}
</form></details></div>`;
  return {
    title: `Correction: ${k.location_name}`,
    main: html`${crumbs([{ href: '/', label: 'To do' }, { href: back, label: 'Corrections' }, { label: k.location_name }])}${pageHead('Correction', badge(STATUS_WORDS[k.status] ?? k.status, pending ? 'attention' : ''))}${doneNotice(url.searchParams.get('done'))}
${urgent && pending ? html`<div class="notice warn" role="note"><strong>This is about privacy.</strong><p>If it is urgent, take the place off the public side first, then deal with the details.</p></div>` : ''}
<div class="review"><section class="panel"><h2>What they told us</h2><dl class="kv"><dt>Place</dt><dd><a href="/places/${k.location_id}">${k.location_name}</a></dd><dt>About</dt><dd>${FIELD_WORDS[k.field] ?? k.field}</dd><dt>Received</dt><dd>${niceDateTime(k.created_at)}</dd></dl><p class="private-text">${k.note}</p><p class="help">Private. Check it for personal information.</p></section>${decide}</div>`,
  };
}

// ---------------------------------------------------------------------------------------------
// Data and sharing
// ---------------------------------------------------------------------------------------------

async function dataPage(c: Ctx, url: URL): Promise<Page> {
  if (!hasRole(c.staff, 'moderator')) return noAccess();
  const s = await store.getSettings(c);
  const day = localDateInZone(c.now, c.config.city.timeZone);
  const f = c.config.flags;
  const pauseForm = s.paused
    ? html`<form data-api="/api/v1/settings" data-method="PATCH" data-next="/data" data-done="resumed">${versionField(s.version)}<input type="hidden" name="paused" value="false" data-kind="bool"><input type="hidden" name="reason_code" value="maintenance"><button class="btn" type="submit">Open sharing</button>${formStatus()}</form>`
    : html`<form data-api="/api/v1/settings" data-method="PATCH" data-next="/data" data-done="paused">${versionField(s.version)}<input type="hidden" name="paused" value="true" data-kind="bool">${reasonSelect('reason_code', 'Why are you pausing?', ['maintenance', 'spam', 'privacy', 'other'], REASONS)}<button class="btn danger" type="submit">Pause sharing now</button>${formStatus()}</form>`;
  return {
    title: 'Data and sharing',
    main: html`${pageHead('Data and sharing')}${doneNotice(url.searchParams.get('done'))}
<section class="panel" aria-labelledby="share"><h2 id="share">Visitor sharing</h2>
<p><strong>${!f.contributions ? 'Switched off in this version of the service' : s.paused ? 'Paused' : 'Open'}</strong>${!f.contributions ? '' : s.paused ? ': visitors cannot send anything new.' : ': visitors can share experiences.'}</p>
<p class="help">Pausing stops anything new arriving, straight away. What is already on the map stays as it is. Use it if you see spam or anything harmful.</p>
${f.contributions ? pauseForm : html`<p class="muted">The technical owner switches sharing on or off for the whole service. It is off until the partner, ethics and privacy approvals are in place.</p>`}
<ul class="flags"><li>Experiences: ${f.contributions ? 'on' : 'off'}</li><li>Suggested places: ${f.suggestions ? 'on' : 'off'}</li><li>Corrections: ${f.corrections ? 'on' : 'off'}</li><li>Publishing places without an official assessment: ${f.communityLocations ? 'on' : 'off'}</li></ul></section>
<section class="panel" aria-labelledby="dl"><h2 id="dl">Download what the public can see</h2>
<p>A copy of the places and ratings that are public today (${niceDate(day)}). It has no private notes, no names and no review history. If you share it, say where it came from and the date.</p>
<ul class="dl-links">
<li><p><strong>Spreadsheet (CSV).</strong> Opens in Excel, Numbers or Google Sheets.</p><a class="btn secondary" href="/api/v1/export/public?format=csv" download>Download CSV</a></li>
<li><p><strong>Map data (GeoJSON).</strong> For mapping tools.</p><a class="btn secondary" href="/api/v1/export/public?format=geojson" download>Download GeoJSON</a></li>
<li><p><strong>Plain data (JSON).</strong> For developers.</p><a class="btn secondary" href="/api/v1/export/public?format=json" download>Download JSON</a></li>
</ul></section>
<section class="panel" aria-labelledby="bk"><h2 id="bk">Back up everything</h2>
<p>A full backup includes the private notes and what is waiting for review, so it cannot be downloaded from this page. The person who looks after the technical side makes it, ideally every week and always before big changes.</p>
<details><summary>Instructions for the technical owner</summary>
<ol><li>Sign in to Cloudflare from a trusted computer with multi-factor sign-in.</li>
<li>Run <code>npx wrangler d1 export DATABASE_NAME --remote --output PRIVATE_FOLDER/backup-DATE.sql</code>, using the database name from the project settings and a private folder that is not in the code repository.</li>
<li>Store the file encrypted, in the place the partner has approved. Never commit it, email it or put it in a shared folder.</li>
<li>Every three months, practise restoring a backup into a separate test database and check a few places and the activity log. A backup that has not been restored is not yet a backup.</li></ol>
<p class="help">Backups contain personal information. Delete old ones on the schedule in the privacy plan.</p></details></section>`,
  };
}

// ---------------------------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------------------------

const ACTION_WORDS: Record<string, Record<string, string>> = {
  observation: { approve: 'approved a report', reject: 'rejected a report', withdraw: 'withdrew an approved report', create_official: 'recorded a team assessment' },
  suggestion: { approve: 'added a suggested place as a draft', approve_existing: 'marked a suggestion as already covered', reject: 'rejected a suggested place' },
  correction: { approve: 'marked a correction as dealt with', reject: 'declined a correction' },
  location: { create_draft: 'added a draft place', update: 'edited a place', publish_community: 'published a community place', publish_official: 'made a place officially verified', unpublish: 'took a place off the public side', archive: 'archived a place', demote: 'sent an official place back to draft because an assessment was withdrawn', invalidate_official: 'sent an official place back to draft because its position or type changed' },
  facility: { update_facilities: 'updated facilities and quiet space' },
  settings: { pause: 'paused visitor sharing', resume: 'opened visitor sharing' },
};

async function activityPage(c: Ctx, url: URL): Promise<Page> {
  if (!hasRole(c.staff, 'moderator')) return noAccess();
  const r = await store.listAudit(c, url.searchParams.get('cursor'), 50);
  if (!r.ok) return problem(r.message);
  const link = (t: string, id: string): SafeHtml | string => (t === 'location' || t === 'facility' ? html` <a href="/places/${id}">Open the place</a>` : t === 'observation' ? html` <a href="/review/contributions/${id}">Open</a>` : t === 'suggestion' ? html` <a href="/review/suggestions/${id}">Open</a>` : t === 'correction' ? html` <a href="/review/corrections/${id}">Open</a>` : '');
  return {
    title: 'Activity',
    main: html`${pageHead('Activity')}<p class="lead">A permanent record of what the team did. It cannot be edited. Newest first.</p>
${r.items.length === 0 ? emptyState('Nothing has happened yet.', 'Approvals, edits and publishing will be listed here.') : html`<ul class="timeline">${r.items.map((i) => {
  const who = i['actor_id'] === c.staff.id ? 'You' : 'A colleague';
  const t = String(i['entity_type']);
  const words = ACTION_WORDS[t]?.[String(i['action'])] ?? String(i['action']);
  return html`<li><time datetime="${String(i['created_at'])}">${niceDateTime(String(i['created_at']))}</time><span><strong>${who}</strong> ${words}. <span class="muted">${REASONS[String(i['reason_code'])] ?? ''}.</span>${link(t, String(i['entity_id']))}</span></li>`;
})}</ul>${r.next ? html`<p class="more-link"><a class="btn secondary" href="/activity?cursor=${r.next}">Older</a></p>` : ''}`}`,
  };
}

// ---------------------------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------------------------

export async function handlePage(request: Request, c: Ctx, path: string, url: URL, requestId: string): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const page = await route(c, path, url);
  if (!page) return null;
  return html200(shell({ staff: c.staff, config: c.config, title: page.title, path, main: page.main }), requestId, page.status ?? 200);
}

async function route(c: Ctx, path: string, url: URL): Promise<Page | null> {
  if (path === '/') return dashboard(c, url);
  if (path === '/data') return dataPage(c, url);
  if (path === '/activity') return activityPage(c, url);
  const q = /^\/review\/(contributions|suggestions|corrections)(?:\/([^/]+))?$/.exec(path);
  if (q) {
    const kind: Kind = q[1] === 'contributions' ? 'observation' : q[1] === 'suggestions' ? 'suggestion' : 'correction';
    const id = q[2];
    if (!id) return queuePage(c, kind, url);
    if (!isUuid(id)) return notFoundPage();
    return kind === 'observation' ? observationPage(c, id, url) : kind === 'suggestion' ? suggestionPage(c, id, url) : correctionPage(c, id, url);
  }
  return handlePlacePages(c, path, url, { noAccess, notFoundPage });
}
