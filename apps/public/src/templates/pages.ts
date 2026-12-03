import { html } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { CATEGORIES, FRAMEWORK_VERSION } from '../../../../packages/shared/src/framework.ts';
import type { PublicConfig } from '../../../../packages/shared/src/config.ts';
import { categoryIcon, notice } from './components.ts';

function contactLine(email: string | null, what: string): SafeHtml {
  return email
    ? html`<a href="mailto:${email}">${email}</a>`
    : html`<em>The partner has not yet provided ${what}.</em>`;
}

export function guidePage(): SafeHtml {
  return html`<div class="prose">
<h1>How ratings work</h1>
<p>Each place is described on eight categories, in the same order everywhere. Every rating is a number from 1 to 5 with a plain description. The numbers describe what was observed; they are not scores. A higher number is not worse and a lower number is not better. Some people look for more of something and some look for less.</p>
<p>"Not assessed" means nobody rated that category on that visit. It is never treated as zero or as a good or bad result.</p>
<h2>Where the information comes from</h2>
<ul>
  <li><strong>Official assessment:</strong> two separate visits by trained assessors on different days and at different times of day, reviewed by a second person and approved by the partner.</li>
  <li><strong>Community contributions:</strong> reports from people who visited. They are checked by a moderator before they count. A contribution is one report, not one person, and we show the number of contributions only as an amount of information, not how reliable it is.</li>
</ul>
<p>The two are shown separately and never averaged together. Summaries cover the last 365 days. For an even number of ratings we show the two middle categories instead of a decimal average.</p>
<h2>The categories</h2>
${CATEGORIES.map((def) => html`<section aria-labelledby="g-${def.id}"><h3 id="g-${def.id}">${categoryIcon(def, 24)}${def.label}</h3>
<dl>${([1, 2, 3, 4, 5] as const).map((r) => html`<dt>${r}</dt><dd>${def.anchors[r]}</dd>`)}</dl></section>`)}
<h2>Limits</h2>
<p>Conditions change with the time of day, the weather and events. Two visits do not show a pattern. This guide does not predict how busy a place will be and is not medical or safety advice. Framework version ${FRAMEWORK_VERSION} is a proposal that is still being checked with neurodivergent contributors.</p>
</div>`;
}

export function aboutPage(c: PublicConfig): SafeHtml {
  return html`<div class="prose">
<h1>About</h1>
<p>Tyne &amp; Sense helps people anticipate sensory conditions such as sound, light and crowds before they visit a public place in ${c.city.name}. ${c.partnerName ? html`It is a pilot run with ${c.partnerName}.` : 'It is a pilot project.'}</p>
${notice('Pilot status', 'This is a read-only pilot. Public contributions are not open yet, and nothing here has been independently audited.')}
<h2>Method</h2>
<p>Places are described with an eight-category framework. Official assessments need two visits on different days and at different times of day. See <a href="/guide">How ratings work</a>.</p>
<h2>Scope and limits</h2>
<p>Only publicly accessible places are included. The map describes observations, not suitability, and it does not rank places. It does not collect medical information or track visitors.</p>
</div>`;
}

export function privacyPage(c: PublicConfig): SafeHtml {
  return html`<div class="prose">
<h1>Privacy</h1>
${notice('Draft', 'This notice describes how the site works today. The partner has not yet confirmed the data controller, retention periods or legal basis, so it is not a final privacy notice.')}
<h2>What this site does</h2>
<ul>
  <li>There are no accounts, no advertising and no analytics or tracking scripts.</li>
  <li>Your search and filter choices stay in your browser while the page is open and are not sent to us.</li>
  <li>If you pick an appearance (light, dark or high contrast) it is saved in your browser's local storage on your device. Nothing else is stored.</li>
  <li>We do not ask for or use your location.</li>
</ul>
<h2>What other services see</h2>
<p>The site is hosted on Cloudflare, which processes network information such as IP addresses and requests in order to deliver and protect the site. When the map is turned on, your browser also loads map tiles from MapTiler. Both can receive technical information such as your IP address and the page address. Staff sign in through Cloudflare Access, which handles staff email addresses.</p>
<h2>Who is responsible</h2>
<p>The data controller, retention periods and your rights will be confirmed before public contributions open${c.partnerName ? html` by ${c.partnerName}` : ''}.</p>
<h2>Contact</h2>
<p>Privacy questions: ${contactLine(c.privacyEmail, 'a privacy contact')}</p>
</div>`;
}

export function accessibilityPage(c: PublicConfig): SafeHtml {
  return html`<div class="prose">
<h1>Accessibility</h1>
<p>We aim for this site to meet the Web Content Accessibility Guidelines (WCAG) 2.2 level AA. <strong>It has not been independently audited yet, and we do not claim conformance.</strong></p>
<h2>What is in place</h2>
<ul>
  <li>Pages work without JavaScript. The list of places and every profile are ordinary web pages.</li>
  <li>Light, dark and high contrast appearances, and support for your system's forced-colours and reduced-motion settings.</li>
  <li>Information is always given in words as well as numbers and shapes; colour is never the only signal.</li>
</ul>
<h2>Testing</h2>
<p>Automated checks run on every change. Testing with screen readers, on real phones and tablets, and with disabled and neurodivergent people has <strong>not been done yet</strong>. We will publish the date and results here when it has.</p>
<h2>Known limitations</h2>
<ul>
  <li>Filtering and the map are not available yet in this version.</li>
  <li>Contribution forms are not available yet.</li>
</ul>
<h2>Tell us about a problem</h2>
<p>${contactLine(c.supportEmail, 'a support contact')}</p>
</div>`;
}

export function contactPage(c: PublicConfig): SafeHtml {
  return html`<div class="prose">
<h1>Contact</h1>
<p>Questions, corrections or problems using the site: ${contactLine(c.supportEmail, 'a contact address')}</p>
<p>Privacy questions: ${contactLine(c.privacyEmail, 'a privacy contact')}</p>
<p>Please do not include personal details about other people.</p>
</div>`;
}

export function notFoundPage(): SafeHtml {
  return html`<div class="prose"><h1>Page not found</h1>
<p>We could not find that page. It may have moved, or the place may no longer be listed.</p>
<p><a class="btn" href="/">Explore places</a></p></div>`;
}

export function unavailablePage(supportEmail: string | null): SafeHtml {
  return html`<div class="prose"><h1>Temporarily unavailable</h1>
<p>We could not load this page right now. Please try again in a few minutes.</p>
<p>${supportEmail ? html`If it keeps happening, contact <a href="mailto:${supportEmail}">${supportEmail}</a>.` : 'If it keeps happening, please contact the partner.'}</p>
<p><a class="btn" href="/">Try again</a></p></div>`;
}
