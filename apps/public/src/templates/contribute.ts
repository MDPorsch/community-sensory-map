// Share an experience (owner decision 1 Dec 2026): quick, optional, welcoming. A compact form of four short questions
// (every one skippable), when and what time of day (defaults ready), and an optional "Add more details" section. The
// five-level framework, null-is-not-zero, visit context and validation are unchanged underneath. Contributions stay
// switched off in production until the partner, ethics and privacy approvals exist (the route answers 404 until then).
import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import type { IconName } from '../../../../packages/shared/src/icons.ts';
import { CATEGORIES, FRAMEWORK_VERSION } from '../../../../packages/shared/src/framework.ts';
import type { CategoryId } from '../../../../packages/shared/src/framework.ts';
import { disc, dots } from './components.ts';
import { chevron } from './components.ts';

interface Question {
  id: CategoryId;
  title: string;
  icon: IconName;
  labels: readonly [string, string, string, string, string];
}

const MAIN: readonly Question[] = [
  { id: 'sound_level', title: 'How was the sound?', icon: 'volume-2', labels: ['Near-silent', 'Quiet', 'Moderate', 'Loud', 'Very loud'] },
  { id: 'lighting_level', title: 'How bright was it?', icon: 'sun', labels: ['Dim', 'Low', 'Moderate', 'Bright', 'Very bright'] },
  { id: 'crowd_level', title: 'How crowded was it?', icon: 'users', labels: ['Nearly empty', 'Few people', 'Moderate', 'Busy', 'Packed'] },
  { id: 'exit_refuge', title: 'How easy was it to step away or leave?', icon: 'door-open', labels: ['Very easy', 'Easy', 'Some effort', 'Difficult', 'Very difficult'] },
];
const EXTRA: readonly Question[] = [
  { id: 'sound_predictability', title: 'How predictable were the sounds?', icon: 'audio-waveform', labels: ['Very predictable', 'Mostly predictable', 'Mixed', 'Often unpredictable', 'Constantly unpredictable'] },
  { id: 'lighting_quality', title: 'What was the light like?', icon: 'lightbulb', labels: ['Natural daylight', 'Warm lighting', 'Mixed lighting', 'Cool white lighting', 'Flickering or glare'] },
  { id: 'smell', title: 'Was there a smell?', icon: 'wind', labels: ['None noticeable', 'Faint', 'Moderate', 'Strong', 'Very strong'] },
  { id: 'visual_stimulation', title: 'How much was there to look at?', icon: 'eye', labels: ['Very little', 'Simple', 'Moderate', 'Busy', 'Intense'] },
];

function question(q: Question): SafeHtml {
  const def = CATEGORIES.find((c) => c.id === q.id);
  return html`<fieldset class="q" data-q="${q.id}"><legend>${disc(q.icon, 18)}${q.title}</legend>
  <div class="chips">
    ${q.labels.map((label, i) => html`<label class="chip"><input type="radio" name="${q.id}" value="${String(i + 1)}" data-desc="${def?.anchors[(i + 1) as 1] ?? ''}"><span>${icon('check', 16, 'tick')}<span class="lbl">${label}</span>${dots(1 << i)}</span></label>`)}
    <label class="chip opt-skip"><input type="radio" name="${q.id}" value="" data-desc="" checked><span>${icon('check', 16, 'tick')}<span class="lbl">Not sure</span></span></label>
  </div>
  <p class="help" data-help="${q.id}" aria-live="polite"></p>
</fieldset>`;
}

export interface ContributeOptions {
  place: { id: string; name: string };
  today: string;
  yesterday: string;
  /** "test" = a local test double that needs no external widget; "widget" = the real Turnstile widget. */
  verification: { mode: 'test' } | { mode: 'widget'; siteKey: string };
}

export function contributePage(o: ContributeOptions): SafeHtml {
  return html`<div class="share">
<a class="back" href="/locations/${o.place.id}">${icon('arrow-right', 18)}Back to ${o.place.name}</a>
<h1>Share your experience of ${o.place.name}</h1>
<p class="hint">A few quick questions about what it was like when you were there. Skip any you are not sure about.</p>
<ul class="steps" aria-label="What to expect"><li>${icon('clock', 16)} About a minute</li><li>${icon('check', 16)} Every question is optional</li><li>${icon('info', 16)} A person checks it before it appears</li></ul>
<p class="no-js-only notice">Sharing needs JavaScript. If it is switched off, please <a href="/contact">contact us</a> instead.</p>
<form id="share-form" class="js-only" novalidate data-location="${o.place.id}" data-today="${o.today}" data-yesterday="${o.yesterday}" data-framework="${FRAMEWORK_VERSION}" data-verify="${o.verification.mode}" data-sitekey="${o.verification.mode === 'widget' ? o.verification.siteKey : ''}">
  ${MAIN.map(question)}
  <fieldset class="q when"><legend>${disc('clock', 18)}When did you visit?</legend>
    <div class="chips">
      <label class="chip"><input type="radio" name="when" value="today" checked><span>${icon('check', 16, 'tick')}Today</span></label>
      <label class="chip"><input type="radio" name="when" value="yesterday"><span>${icon('check', 16, 'tick')}Yesterday</span></label>
      <label class="chip"><input type="radio" name="when" value="other"><span>${icon('check', 16, 'tick')}Another day</span></label>
    </div>
    <div id="other-date" hidden><label for="visit_date">Date of your visit</label><input type="date" id="visit_date" name="visit_date" max="${o.today}"></div>
  </fieldset>
  <fieldset class="q"><legend>${disc('clock', 18)}What time of day?</legend>
    <div class="chips">
      ${(['morning', 'midday', 'afternoon', 'evening', 'late'] as const).map((b, i) => html`<label class="chip"><input type="radio" name="time_band" value="${b}"><span>${icon('check', 16, 'tick')}${['Morning', 'Midday', 'Afternoon', 'Evening', 'Late'][i]}</span></label>`)}
      <label class="chip opt-skip"><input type="radio" name="time_band" value="unknown" checked><span>${icon('check', 16, 'tick')}Not sure</span></label>
    </div>
  </fieldset>
  <details id="more-details"><summary>Add more details (optional) ${chevron()}</summary>
    ${EXTRA.map(question)}
    <div class="q"><label for="weather">Weather, if you were outdoors (optional)</label><input type="text" id="weather" name="weather" maxlength="100" autocomplete="off"></div>
    <div class="q"><label for="general_note">Anything else worth knowing? (optional)</label><textarea id="general_note" name="general_note" maxlength="500" aria-describedby="note-help"></textarea>
    <p id="note-help" class="fine">Describe what you noticed. Please leave out names and personal details.</p></div>
  </details>
  ${o.verification.mode === 'widget' ? html`<div id="turnstile" class="q"></div>` : ''}
  <p id="share-error" class="field-error" role="alert" hidden></p>
  <div class="share-actions"><button type="submit" class="btn" id="send">Send</button><a href="/locations/${o.place.id}">Cancel</a></div>
</form>
<div id="sent" class="sent" role="status" hidden tabindex="-1">
  <h2>Thank you</h2>
  <p>Your experience has been sent.</p>
  <ol class="progress" aria-label="What happens next"><li class="done"><span class="step-mark">${icon('check', 14)}</span><span><strong>Sent.</strong> We have it.</span></li><li><span class="step-mark">2</span><span><strong>A person checks it.</strong> This may take a little while.</span></li><li><span class="step-mark">3</span><span><strong>It appears on the place page</strong> once it has been checked, mixed in with other reports, never on its own.</span></li></ol>
  <p class="muted">Reference: <strong id="receipt"></strong> (it does not identify you).</p>
  <p><a class="btn secondary" href="/locations/${o.place.id}">Back to ${o.place.name}</a></p>
</div>
</div>`;
}

export function contributePlacesPage(places: readonly { id: string; name: string }[], suggest = false): SafeHtml {
  return html`<div class="share">
<h1>Share your experience</h1>
<p class="hint">Which place were you at?</p>
${places.length === 0 ? html`<div class="empty"><p>No places have been published yet.</p></div>` : html`<ul class="places-list">${places.map((p) => html`<li><a href="/contribute/${p.id}">${p.name}</a></li>`)}</ul>`}
${suggest ? html`<p class="suggest-link">Not on the list? <a href="/suggest">Suggest a place</a>.</p>` : ''}
</div>`;
}
