// Generates the v2 DESIGN PROTOTYPES (docs/design/v2/*.html) and their screenshots from the real shared code and the
// FICTIONAL fixtures (npm run design:prototype). The prototypes are static, no-JavaScript pages used to agree the design
// before any application frontend is reworked (Product Direction v2, spec/07). They are not served by the application.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { html, raw } from '../packages/shared/src/html.ts';
import type { SafeHtml } from '../packages/shared/src/html.ts';
import { icon } from '../packages/shared/src/icons.ts';
import type { IconName } from '../packages/shared/src/icons.ts';
import { CATEGORIES, FACILITY_LABELS, LOCATION_CATEGORY_LABELS, TIME_BAND_LABELS } from '../packages/shared/src/framework.ts';
import type { LocationCard } from '../packages/shared/src/aggregation.ts';
import { CARD_PLAIN_IDS, PLAIN_IDS, leadSentence, plainView, refugeLine } from '../packages/shared/src/plain.ts';
import { buildProfile } from '../packages/shared/src/read-model.ts';
import { describeDimension, formatDateLong, shortAnchor } from '../packages/shared/src/present.ts';
import { buildFixtures, TEST_TODAY } from '../tests/fixtures/index.ts';
import { profileDataFor } from '../tests/fixtures/domain.ts';
import { fixtureCards } from '../tests/unit/helpers.ts';

const out = resolve(import.meta.dirname, '../docs/design/v2');
const shots = resolve(out, 'screenshots');
mkdirSync(shots, { recursive: true });

const { cards, byKey } = fixtureCards();
const fx = buildFixtures();
const profile = buildProfile(profileDataFor(fx, 'library'), TEST_TODAY)!;

// ---- shared pieces -----------------------------------------------------------------------------------------------
const chev = icon('chevron-down', 20);

function shell(title: string, current: 'explore' | 'how' | 'share' | null, main: SafeHtml, theme = ''): string {
  return `<!doctype html>
<html lang="en-GB"${theme ? ` data-theme="${theme}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Sensory Map (design prototype)</title>
<link rel="stylesheet" href="design.css">
</head>
<body>
${html`<header class="site-header"><div class="wrap">
  <a class="brand" href="home-map.html"><span class="ico">${icon('leaf', 22)}</span>Sensory Map</a>
  <nav class="nav" aria-label="Main">
    <a href="home-map.html"${current === 'explore' ? ' aria-current="page"' : ''}>Explore</a>
    <a href="place.html">How it works</a>
    <a href="contribute.html"${current === 'share' ? ' aria-current="page"' : ''}>Share an experience</a>
  </nav>
  <button type="button" class="menu-btn" aria-expanded="false">${icon('menu', 20)}Menu</button>
</div></header>`}
<main id="main">
${main}
</main>
${html`<footer class="site-footer"><div class="wrap">
  <ul><li><a href="#">About</a></li><li><a href="#">How ratings work</a></li><li><a href="#">Privacy</a></li><li><a href="#">Accessibility</a></li><li><a href="#">Contact</a></li><li><a href="#">Appearance</a></li></ul>
  <p>Information describes recorded visits, not guarantees. Conditions change. Design prototype with fictional places.</p>
</div></footer>`}
</body>
</html>
`;
}

function trait(name: IconName, text: string): SafeHtml {
  return html`<li><span class="ico">${icon(name, 20)}</span><span>${text}</span></li>`;
}

function place(card: LocationCard, selected = false, peek = false): SafeHtml {
  const v = plainView(card, CARD_PLAIN_IDS);
  const refuge = refugeLine(card);
  return html`<li class="place${selected ? ' selected' : ''}">
  <div><h3><a href="place.html"${selected ? ' aria-current="true"' : ''}>${card.name}</a></h3><p class="kind">${LOCATION_CATEGORY_LABELS[card.category]}</p></div>
  ${card.operational_status === 'temporarily_closed' ? html`<p class="closed">${icon('info', 18)}Temporarily closed</p>` : ''}
  ${v.lines.length > 0
    ? html`<ul class="traits">${v.lines.map((l) => trait(l.icon, l.text))}${refuge ? trait('leaf', refuge) : ''}</ul>`
    : html`<p class="muted">We do not have information about this place yet.</p>`}
  <p class="basis">${v.basis}</p>
  ${peek ? '' : html`<span class="go" aria-hidden="true">See what to expect ${icon('arrow-right', 18)}</span>`}
</li>`;
}

const PINS: [number, number][] = [[250, 220], [430, 300], [560, 190], [330, 420], [610, 380], [180, 340], [470, 470], [380, 150], [690, 300], [120, 200]];
function mapSvg(selectedIndex: number): SafeHtml {
  const pins = cards.slice(0, PINS.length).map((c, i) => {
    const [x, y] = PINS[i] as [number, number];
    const sel = i === selectedIndex;
    return html`<g transform="translate(${x} ${y})${sel ? ' scale(1.4)' : ''}"><path d="M0 0c-6-8-17-15-17-27a17 17 0 0 1 34 0c0 12-11 19-17 27z" fill="var(--accent)" stroke="var(--paper)" stroke-width="3"/><circle cy="-27" r="6.5" fill="var(--paper)"/></g>${sel ? html`<text class="pin-label" x="${x + 28}" y="${y - 28}">${c.name.replace('Fictional ', '')}</text>` : ''}`;
  });
  return html`<svg viewBox="0 0 800 640" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map of Example City with ${pins.length} places (mock map)">
  <rect width="800" height="640" fill="var(--map-land)"/>
  <path d="M-20 450 C120 395 250 495 390 450 S650 345 820 415 V540 C650 480 520 585 390 560 S120 540 -20 585Z" fill="var(--map-water)"/>
  <ellipse cx="640" cy="170" rx="120" ry="75" fill="var(--map-park)"/>
  <rect x="90" y="90" width="170" height="120" rx="48" fill="var(--map-park)"/>
  <g fill="none" stroke-linecap="round">
    <path d="M-10 270 H810 M-10 120 H810 M-10 340 C200 330 400 380 810 300 M170 -10 V650 M410 -10 V650 M620 -10 C600 200 640 400 600 650" stroke="var(--map-edge)" stroke-width="18"/>
    <path d="M-10 270 H810 M-10 120 H810 M-10 340 C200 330 400 380 810 300 M170 -10 V650 M410 -10 V650 M620 -10 C600 200 640 400 600 650" stroke="var(--map-road)" stroke-width="13"/>
  </g>
  ${pins}
</svg>`;
}

const searchBox = html`<div class="search"><label class="sr" for="q">Search for a place or a type of place</label>${icon('search', 22)}<input id="q" type="search" placeholder="Search by name or type" autocomplete="off"></div>`;

function controls(view: 'map' | 'list', activeCount = 0, expanded = false): SafeHtml {
  return html`<div class="controls">
  <div class="switch" role="group" aria-label="Show places as">
    <button type="button" aria-pressed="${view === 'map' ? 'true' : 'false'}">${icon('map', 20)}Map</button>
    <button type="button" aria-pressed="${view === 'list' ? 'true' : 'false'}">${icon('list', 20)}List</button>
  </div>
  <button type="button" class="prefs-btn" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="prefs">${icon('sliders-horizontal', 20)}Preferences${activeCount > 0 ? html` <span class="count" aria-label="${activeCount} chosen">${activeCount}</span>` : ''}<span class="chev">${chev}</span></button>
</div>`;
}

const chip = (name: string, label: string, checked = false): SafeHtml =>
  html`<label class="chip"><input type="checkbox" name="${name}"${checked ? ' checked' : ''}><span>${raw(icon('check', 16).toString().replace('class="icon"', 'class="icon tick"'))}${label}</span></label>`;

function group(ico: IconName, legend: string, chips: SafeHtml[]): SafeHtml {
  return html`<fieldset class="group"><legend><span class="ico">${icon(ico, 18)}</span>${legend}</legend><div class="chips">${chips}</div></fieldset>`;
}

const preferencesPanel = html`<section class="prefs" id="prefs" aria-label="Preferences">
  <p class="lede">Show places that suit you. Choose any that apply; you can choose more than one in each group.</p>
  ${group('volume-2', 'Sound', [chip('s', 'Hushed', true), chip('s', 'Moderate'), chip('s', 'Lively')])}
  ${group('sun', 'Light', [chip('l', 'Soft', true), chip('l', 'Even'), chip('l', 'Bright')])}
  ${group('users', 'Crowds', [chip('c', 'Few people'), chip('c', 'Some people'), chip('c', 'Busy')])}
  ${group('leaf', 'Quiet space', [chip('r', 'A quiet space is available')])}
  <details><summary>More preferences ${chev}</summary>
    <p class="muted small" style="margin:.25rem 0 1rem">Smell, what there is to see, time of day, where the information comes from, facilities and type of place.</p>
  </details>
  <div class="prefs-actions"><a class="btn" href="#">Show 3 places</a><button type="button" class="linklike">Clear all</button></div>
</section>`;

// ---- pages -------------------------------------------------------------------------------------------------------
const featured = cards.findIndex((c) => c.id === byKey['library']!.id);
const railList = (n = 6) => html`<ul class="places only-wide" aria-label="Places">${cards.slice(0, n).map((c, i) => place(c, i === featured))}</ul>`;

const homeMap = html`<div class="wrap home">
  <h1>Find a place. See what to expect.</h1>
  <div class="split">
    <div class="rail">
      <div class="stack">${searchBox}${controls('map')}</div>
      ${railList()}
    </div>
    <div class="map map-mobile" id="map">${mapSvg(featured)}<span class="tag tl">Mock map</span><span class="tag br">Map tiles and attribution appear here</span>
      <ul class="peek only-narrow places" aria-label="Selected place">${place(cards[featured] as LocationCard, false, true)}</ul>
    </div>
  </div>
</div>`;

const homeList = html`<div class="wrap home">
  <h1>Find a place. See what to expect.</h1>
  <div class="stack">${searchBox}${controls('list')}</div>
  <p class="muted" style="margin-block:1rem .75rem" role="status">${cards.length} places</p>
  <ul class="places grid" aria-label="Places">${cards.map((c) => place(c))}</ul>
</div>`;

const homePrefs = html`<div class="wrap home">
  <h1>Find a place. See what to expect.</h1>
  <div class="split">
    <div class="rail">
      <div class="stack">${searchBox}${controls('map', 2, true)}${preferencesPanel}</div>
      ${html`<ul class="places only-wide" aria-label="Places that match">${cards.slice(0, 3).map((c, i) => place(c, i === 0))}</ul>`}
    </div>
    <div class="map map-mobile" id="map">${mapSvg(0)}<span class="tag tl">Mock map</span><span class="tag br">Map tiles and attribution appear here</span></div>
  </div>
</div>`;

const dimRows = CATEGORIES.map((def) => html`<div><dt>${def.label}</dt><dd>${describeDimension(def, profile.official.overall[def.id])}</dd></div>`);
const facilityRows = profile.facility_details.map((f) => html`<div><dt>${FACILITY_LABELS[f.facility]}</dt><dd>${f.status === 'present' ? 'Yes' : f.status === 'absent' ? 'No' : 'Not confirmed'}${f.detail ? ` · ${f.detail}` : ''}</dd></div>`);
const visitRows = profile.official_visits.map((v) => html`<div><dt>${formatDateLong(v.visit_date)} · ${TIME_BAND_LABELS[v.time_band].split(' (')[0]}</dt><dd>${v.public_note || 'No note.'}</dd></div>`);
const view = plainView(profile, PLAIN_IDS);
const refuge = refugeLine(profile);

const tiles = view.lines.map((l) => html`<li class="tile"><span class="ico">${icon(l.icon, 24)}</span><div><h3>${l.label}</h3><p>${l.text}</p></div></li>`);

const placePage = html`<div class="wrap">
  <a class="back" href="home-list.html">${icon('arrow-right', 18)}All places</a>
  <div class="profile-grid">
    <div>
      <div class="profile-head">
        <h1>${profile.name}</h1>
        <p class="muted">${LOCATION_CATEGORY_LABELS[profile.category]}</p>
        <p class="who">${icon('check', 16)}${view.basis}</p>
      </div>
      <p class="lead">${profile.public_summary || leadSentence(view)}</p>
      ${refuge ? html`<div class="callout"><span class="ico" style="background:var(--paper)">${icon('leaf', 22)}</span><div><strong>${refuge}</strong><span class="muted">${profile.refuge_note || ''}</span></div></div>` : ''}
      <h2 class="sr">What to expect</h2>
      <ul class="tiles">${tiles}</ul>
    </div>
    <aside>
      <div class="photo" role="img" aria-label="Photo placeholder">${icon('leaf', 28)}<span>A photo goes here only when we have one we are allowed to use</span></div>
      <div class="callout" style="display:grid;gap:.75rem;background:var(--paper);border:1px solid var(--hair);margin:0">
        <h2 style="font-size:1.25rem">Been here?</h2>
        <p class="muted">Tell us what it was like. A few quick questions, and you can skip any you are not sure about.</p>
        <a class="btn" href="contribute.html">${icon('message-circle', 20)}Share your experience</a>
        <a href="#" class="small">Suggest a correction</a>
      </div>
    </aside>
  </div>
  <div style="max-width:46rem">
    <h2 class="sr">More detail</h2>
    <details class="more" open><summary>Scores and ratings <span class="chev">${chev}</span></summary><div class="body"><p class="muted small" style="margin-bottom:1rem">What our team recorded on ${profile.official.total_observations} visits, on a five-step scale. Detail for people who want it.</p><dl class="rows">${dimRows}</dl></div></details>
    <details class="more"><summary>How it varies through the day <span class="chev">${chev}</span></summary><div class="body"><p class="muted">Time-of-day detail appears here.</p></div></details>
    <details class="more"><summary>Visits and assessments <span class="chev">${chev}</span></summary><div class="body"><dl class="rows">${visitRows}</dl></div></details>
    <details class="more"><summary>Facilities and access <span class="chev">${chev}</span></summary><div class="body"><dl class="rows">${facilityRows}</dl></div></details>
    <details class="more"><summary>About this information <span class="chev">${chev}</span></summary><div class="body"><p>Descriptions come from recorded visits, not from the venue, and conditions change from visit to visit. A place we describe as quiet can still be loud on a busy day. <a href="#">How ratings work</a></p></div></details>
    <p class="disclaimer">This describes what was observed on recorded visits. It is not a promise about what you will find, and it is not advice about what suits you.</p>
  </div>
</div>`;

const sound = CATEGORIES.find((c) => c.id === 'sound_level')!;
const options = ([1, 2, 3, 4, 5] as const).map((r) => {
  const [head, ...rest] = sound.anchors[r].split(':');
  return html`<div class="option"><input type="radio" id="o${r}" name="sound"${r === 2 ? ' checked' : ''}><label for="o${r}"><span class="dot">${icon('check', 16)}</span><span><strong>${shortAnchor(sound.anchors[r])}</strong><small>${(() => { const t = (rest.join(':').trim() || head || '').replace(/\.$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); })()}</small></span></label></div>`;
});
const contribute = html`<div class="wrap flow">
  <a class="back" href="place.html">${icon('arrow-right', 18)}Back to ${profile.name}</a>
  <div class="progress"><ol aria-hidden="true"><li aria-current="step"></li><li></li><li></li><li></li></ol><span>Question 1 of 4</span></div>
  <h1>How was the sound?</h1>
  <p class="hint">Choose what it was like when you were there. If you are not sure, you can skip.</p>
  <fieldset class="options"><legend class="sr">How was the sound?</legend>${options}</fieldset>
  <div class="flow-actions"><a class="btn" href="#">Next ${icon('arrow-right', 18)}</a><button type="button" class="linklike">Skip this question</button></div>
  <p class="prototype-note"><strong>Prototype note.</strong> Contributions are switched off until the partner, ethics and privacy approvals are in place. This shows how the questions could feel: short, one at a time, easy to skip.</p>
</div>`;

const pages: [string, string][] = [
  ['home-map', shell('Explore', 'explore', homeMap)],
  ['home-list', shell('Explore', 'explore', homeList)],
  ['home-preferences', shell('Explore with preferences', 'explore', homePrefs)],
  ['place', shell(profile.name, null, placePage)],
  ['contribute', shell('Share your experience', 'share', contribute)],
];
for (const [name, body] of pages) writeFileSync(resolve(out, `${name}.html`), body);
console.log(`wrote ${pages.length} prototype pages to docs/design/v2/`);

// ---- screenshots -------------------------------------------------------------------------------------------------
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer((req, res) => {
  const path = resolve(out, `.${new URL(req.url ?? '/', 'http://x').pathname}`);
  if (!path.startsWith(out)) return void res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' }).end(readFileSync(path));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

interface Shot { file: string; page: string; w: number; h: number; full?: boolean; theme?: string }
const SHOTS: Shot[] = [
  { file: '01-home-map-mobile.png', page: 'home-map', w: 390, h: 844 },
  { file: '02-home-map-desktop.png', page: 'home-map', w: 1280, h: 800 },
  { file: '03-home-list-mobile.png', page: 'home-list', w: 390, h: 844 },
  { file: '04-home-list-desktop.png', page: 'home-list', w: 1280, h: 800 },
  { file: '05-preferences-mobile.png', page: 'home-preferences', w: 390, h: 844, full: true },
  { file: '06-preferences-desktop.png', page: 'home-preferences', w: 1280, h: 800 },
  { file: '07-place-mobile.png', page: 'place', w: 390, h: 844, full: true },
  { file: '08-place-desktop.png', page: 'place', w: 1280, h: 800, full: true },
  { file: '09-contribute-mobile.png', page: 'contribute', w: 390, h: 844 },
  { file: '10-contribute-desktop.png', page: 'contribute', w: 1280, h: 800 },
  { file: '11-home-map-mobile-dark.png', page: 'home-map', w: 390, h: 844, theme: 'dark' },
  { file: '12-place-mobile-high-contrast.png', page: 'place', w: 390, h: 844, theme: 'contrast' },
];
const browser = await chromium.launch();
try {
  for (const s of SHOTS) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(`${base}/${s.page}.html`);
    if (s.theme) await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), s.theme);
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => document.fonts.check('700 16px "Atkinson Hyperlegible"'));
    if (!loaded) throw new Error('Atkinson Hyperlegible did not load for the prototype screenshots');
    await page.screenshot({ path: resolve(shots, s.file), fullPage: s.full ?? false });
    await ctx.close();
    console.log('wrote', s.file);
  }
} finally {
  await browser.close();
  server.close();
}
