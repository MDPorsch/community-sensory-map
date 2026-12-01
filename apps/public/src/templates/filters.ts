// Search, view switch and preferences. Rendered by the server but only shown when JavaScript runs (class js-only):
// filtering is a progressive enhancement over the complete server-rendered list. Preferences are COLLAPSED by default
// on every screen size (owner decision 1 Dec 2026).
import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import type { IconName } from '../../../../packages/shared/src/icons.ts';
import { FACILITY_IDS, FACILITY_LABELS, LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS, TIME_BANDS } from '../../../../packages/shared/src/framework.ts';
import { bandName, PLAIN_IDS } from '../../../../packages/shared/src/plain.ts';
import { MORE_PREFERENCE_GROUPS, PREFERENCE_GROUPS } from '../../../../packages/shared/src/preferences.ts';
import type { PreferenceGroup } from '../../../../packages/shared/src/preferences.ts';
import { chevron, chip, disc } from './components.ts';

const ICON_OF: Record<string, IconName> = {
  sound_level: 'volume-2', lighting_level: 'sun', crowd_level: 'users', sound_predictability: 'audio-waveform', lighting_quality: 'lightbulb', smell: 'wind', visual_stimulation: 'eye', exit_refuge: 'door-open',
};

function group(g: PreferenceGroup): SafeHtml {
  return html`<fieldset class="group"><legend>${disc(ICON_OF[g.id] ?? 'info', 18)}${g.legend}</legend><div class="chips">${g.options.map(([bucket, label]) => chip(`r-${g.id}`, bucket, label))}</div></fieldset>`;
}

export function finderForm(opts: { map: boolean }): SafeHtml {
  void PLAIN_IDS;
  return html`<form id="finder" class="finder js-only" role="search" aria-label="Find places" novalidate>
  <div class="search"><label for="q">Search by name or type of place</label>${icon('search', 22)}<input type="search" id="q" name="q" placeholder="Search by name or type" autocomplete="off" spellcheck="false"></div>
  <div class="controls">
    ${opts.map
    ? html`<div class="switch" id="view-switch" role="group" aria-label="Show places as" hidden>
      <button type="button" id="view-map" aria-pressed="true">${icon('map', 20)}Map</button>
      <button type="button" id="view-list" aria-pressed="false">${icon('list', 20)}List</button>
    </div>`
    : ''}
    <button type="button" class="prefs-btn" id="prefs-toggle" aria-expanded="false" aria-controls="prefs">${icon('sliders-horizontal', 20)}Preferences <span class="count" id="prefs-count" hidden></span>${chevron()}</button>
    <button type="button" class="linklike" id="clear-filters" hidden>Clear preferences</button>
  </div>
  <section class="prefs" id="prefs" aria-label="Preferences" hidden>
    <p class="lede">Show places that suit you. Choose any that apply; you can choose more than one in each group.</p>
    ${PREFERENCE_GROUPS.map(group)}
    <fieldset class="group"><legend>${disc('leaf', 18)}Quiet space</legend><div class="chips">${chip('refuge', 'yes', 'A quiet space is available')}</div></fieldset>
    <details id="more-prefs"><summary>More preferences ${chevron()}</summary>
      ${MORE_PREFERENCE_GROUPS.map(group)}
      <fieldset class="group"><legend>${disc('clock', 18)}Time of day</legend><div class="chips">${chip('time', '', 'Any time', 'radio', true)}${TIME_BANDS.filter((b) => b !== 'unknown').map((b) => chip('time', b, bandName(b), 'radio'))}</div></fieldset>
      <fieldset class="group"><legend>${disc('info', 18)}Where the information comes from</legend><div class="chips">${chip('source', 'auto', 'Automatic', 'radio', true)}${chip('source', 'official', "Our team's visits", 'radio')}${chip('source', 'community', 'Visitor reports', 'radio')}</div></fieldset>
      <fieldset class="group"><legend>${disc('check', 18)}Facilities confirmed as present</legend><div class="chips">${FACILITY_IDS.map((f) => chip(`f-${f}`, 'present', FACILITY_LABELS[f]))}</div></fieldset>
      <fieldset class="group"><legend>${disc('map-pin', 18)}Type of place</legend><div class="chips">${LOCATION_CATEGORIES.map((c) => chip('type', c, LOCATION_CATEGORY_LABELS[c]))}</div></fieldset>
    </details>
    <div class="prefs-actions"><button type="button" class="btn" id="prefs-done">Show places</button></div>
  </section>
</form>
<p id="filter-error" class="notice" role="status" hidden></p>`;
}
