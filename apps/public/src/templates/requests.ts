// Two short forms for people who cannot find a place or who spot something wrong. Same calm design as "Share your
// experience": few questions, plain words, every field explained, nothing stored in the browser. Neither form can change
// anything: a person reads every suggestion and correction before anything happens.
import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS } from '../../../../packages/shared/src/framework.ts';

export type Verification = { mode: 'test' } | { mode: 'widget'; siteKey: string };

const CORRECTION_CHOICES: readonly { value: string; label: string }[] = [
  { value: 'address', label: 'The address' },
  { value: 'coordinates', label: 'Where it is on the map' },
  { value: 'closure', label: 'It has closed or moved' },
  { value: 'facility', label: 'A facility (toilets, seating…)' },
  { value: 'sensory', label: 'The sound, light or crowds' },
  { value: 'privacy', label: 'A privacy concern' },
  { value: 'other', label: 'Something else' },
];

const sent = (receiptNote: string, back: SafeHtml): SafeHtml => html`<div id="sent" class="sent" role="status" hidden tabindex="-1">
  <h2>Thank you</h2>
  <p>${receiptNote}</p>
  <ol class="progress" aria-label="What happens next"><li class="done"><span class="step-mark">${icon('check', 14)}</span><span><strong>Sent.</strong> We have it.</span></li><li><span class="step-mark">2</span><span><strong>A person reads it.</strong> Nothing changes until they have checked.</span></li></ol>
  <p class="muted">Reference: <strong id="receipt"></strong> (it does not identify you).</p>
  <p>${back}</p>
</div>`;

const err = (name: string): SafeHtml => html`<p class="field-error" data-error-for="${name}" id="err-${name}" hidden></p>`;

export function suggestPage(v: Verification): SafeHtml {
  return html`<div class="share">
<a class="back" href="/">${icon('arrow-right', 18)}Back to places</a>
<h1>Suggest a place</h1>
<p class="hint">Is somewhere missing from the map? Tell us about it. A person checks every suggestion before anything is added, so it may take a little while.</p>
<p class="no-js-only notice">This form needs JavaScript. If it is switched off, please <a href="/contact">contact us</a> instead.</p>
<form class="js-only" id="request-form" novalidate data-kind="suggestion" data-endpoint="/api/v1/suggestions" data-action="suggest" data-verify="${v.mode}" data-sitekey="${v.mode === 'widget' ? v.siteKey : ''}">
  <div class="q"><label for="name">Name of the place</label><input type="text" id="name" name="name" maxlength="120" autocomplete="off" aria-describedby="err-name">${err('name')}</div>
  <div class="q"><label for="address">Address, or where it is</label><input type="text" id="address" name="address" maxlength="240" autocomplete="off" aria-describedby="err-address">${err('address')}</div>
  <div class="q"><label for="category">What kind of place is it?</label><select id="category" name="category">${LOCATION_CATEGORIES.map((c) => html`<option value="${c}"${c === 'other' ? ' selected' : ''}>${LOCATION_CATEGORY_LABELS[c]}</option>`)}</select>${err('category')}</div>
  <div class="q"><label for="note">Anything else that would help us find it? (optional)</label><textarea id="note" name="note" maxlength="500" aria-describedby="note-help err-note"></textarea><p id="note-help" class="fine">Please leave out names and personal details.</p>${err('note')}</div>
  ${v.mode === 'widget' ? html`<div id="turnstile" class="q"></div>` : ''}
  <p id="request-error" class="field-error" role="alert" hidden></p>
  <div class="share-actions"><button type="submit" class="btn" id="send">Send</button><a href="/">Cancel</a></div>
</form>
${sent('Your suggestion has been sent. A person will look at it. It may not be added, and we cannot always tell you what happened.', html`<a class="btn secondary" href="/">Back to places</a>`)}
</div>`;
}

export function correctionPage(place: { id: string; name: string }, v: Verification): SafeHtml {
  return html`<div class="share">
<a class="back" href="/locations/${place.id}">${icon('arrow-right', 18)}Back to ${place.name}</a>
<h1>Tell us what is wrong at ${place.name}</h1>
<p class="hint">Spotted something that is out of date or not right? Tell us. A person reads every message, and nothing changes until they have checked.</p>
<p class="no-js-only notice">This form needs JavaScript. If it is switched off, please <a href="/contact">contact us</a> instead.</p>
<form class="js-only" id="request-form" novalidate data-kind="correction" data-endpoint="/api/v1/locations/${place.id}/corrections" data-action="correct" data-verify="${v.mode}" data-sitekey="${v.mode === 'widget' ? v.siteKey : ''}">
  <fieldset class="q"><legend>What is it about?</legend>
    <div class="chips">${CORRECTION_CHOICES.map((c) => html`<label class="chip"><input type="radio" name="field" value="${c.value}"><span>${icon('check', 16, 'tick')}${c.label}</span></label>`)}</div>
    ${err('field')}
  </fieldset>
  <div class="q"><label for="note">What is wrong?</label><textarea id="note" name="note" maxlength="500" aria-describedby="note-help err-note"></textarea><p id="note-help" class="fine">A sentence or two is enough. Please leave out names and personal details.</p>${err('note')}</div>
  ${v.mode === 'widget' ? html`<div id="turnstile" class="q"></div>` : ''}
  <p id="request-error" class="field-error" role="alert" hidden></p>
  <div class="share-actions"><button type="submit" class="btn" id="send">Send</button><a href="/locations/${place.id}">Cancel</a></div>
</form>
${sent('Your message has been sent. A person will read it and look into it.', html`<a class="btn secondary" href="/locations/${place.id}">Back to ${place.name}</a>`)}
</div>`;
}
