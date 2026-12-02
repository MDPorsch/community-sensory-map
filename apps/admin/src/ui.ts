// Staff area building blocks: the page shell, navigation by role, status wording and small form controls.
// Plain words throughout. Every value is escaped by the html template; no inline script.
import { html, raw } from '../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../packages/shared/src/html.ts';
import { icon } from '../../../packages/shared/src/icons.ts';
import { hasRole } from '../../../packages/shared/src/staff.ts';
import type { Staff } from '../../../packages/shared/src/staff.ts';
import type { AdminConfig } from '../../../packages/shared/src/config.ts';
import { displayDate } from '../../../packages/shared/src/dates.ts';

export interface Shell {
  staff: Staff;
  config: AdminConfig;
  title: string;
  path: string;
  main: SafeHtml;
  scripts?: readonly string[];
}

/** "12 Nov 2026" from an ISO date or timestamp. */
export const niceDate = displayDate;

/** "12 Nov 2026, 14:05 UTC" from an ISO timestamp. */
export function niceDateTime(iso: string): string {
  const m = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/.exec(iso);
  return m ? `${niceDate(iso)}, ${m[1]}:${m[2]} UTC` : niceDate(iso);
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function navFor(staff: Staff): readonly { href: string; label: string; match: (p: string) => boolean }[] {
  const items = [{ href: '/', label: 'To do', match: (p: string) => p === '/' || p.startsWith('/review') }, { href: '/places', label: 'Places', match: (p: string) => p.startsWith('/places') }];
  if (hasRole(staff, 'moderator')) {
    items.push({ href: '/data', label: 'Data and sharing', match: (p) => p.startsWith('/data') }, { href: '/activity', label: 'Activity', match: (p) => p.startsWith('/activity') });
  }
  return items;
}

const roleWords = (s: Staff): string => (hasRole(s, 'moderator') && hasRole(s, 'assessor') ? 'reviewer and assessor' : hasRole(s, 'moderator') ? 'reviewer' : 'assessor');

export function shell(o: Shell): string {
  const testSignIn = o.config.testAccess !== null;
  const doc = html`<!doctype html>
<html lang="en-GB" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title} | Sensory Map team area</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/styles.css">
<link rel="stylesheet" href="/assets/css/admin.css">
<script src="/assets/js/theme-init.js"></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
${o.config.appEnv === 'staging' ? html`<p class="env-banner" role="note">Test version: this is the test team area, not the live service.</p>` : ''}
<header class="site-header" id="site-header">
  <div class="container">
    <a class="brand" href="/"><span class="ico">${icon('leaf', 22)}</span><span>Sensory Map</span></a>
    <span class="staff-tag">Team area</span>
    <button type="button" class="btn secondary menu-toggle js-only" id="menu-toggle" aria-expanded="false" aria-controls="site-menu">${icon('menu', 20)}<span>Menu</span></button>
    <div class="site-menu" id="site-menu">
      <nav class="site-nav" aria-label="Main">
        <ul>${navFor(o.staff).map((n) => raw(`<li><a href="${n.href}"${n.match(o.path) ? ' aria-current="page"' : ''}>${n.label}</a></li>`))}</ul>
      </nav>
      <div class="appearance js-only">
        <label for="theme">Appearance</label>
        <select id="theme" name="theme">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="contrast">High contrast</option>
        </select>
      </div>
    </div>
  </div>
</header>
<main id="main" tabindex="-1">
  <div class="container">
<noscript><div class="notice warn"><strong>This area needs JavaScript.</strong><p>Turn it on for this site to approve, save or publish anything. You can still read everything.</p></div></noscript>
${o.main}
  </div>
</main>
<footer class="site-footer">
  <div class="container">
    <div class="signed-in">Signed in as ${o.staff.email} (${roleWords(o.staff)}). ${testSignIn ? html`<form method="post" action="/__test/logout"><button class="linklike" type="submit">Sign out of this preview</button></form>` : html`<a href="/cdn-cgi/access/logout">Sign out</a>`}</div>
    <p>This area is for the Sensory Map team. Nothing here is visible to the public until you publish it. Take care with anything personal: you only need what is shown on screen.</p>
  </div>
</footer>
<script src="/assets/js/theme.js" defer></script>
<script src="/assets/js/menu.js" defer></script>
${(o.scripts ?? ['/assets/js/admin.js']).map((s) => raw(`<script src="${s}" defer></script>`))}
</body>
</html>
`;
  return doc.toString();
}

/** A one-sentence confirmation shown after an action, chosen from a fixed list (never from the URL text). */
const DONE: Readonly<Record<string, string>> = {
  saved: 'Saved.',
  approved: 'Approved. It now shows on the public page.',
  rejected: 'Rejected. It will not be shown.',
  decided: 'Done.',
  withdrawn: 'Withdrawn. It no longer counts.',
  created: 'The place has been added as a draft. Nobody outside the team can see it yet.',
  published: 'Published. People can now find this place.',
  official: 'This place is now shown as officially verified.',
  unpublished: 'Taken off the public side. It is saved as a draft.',
  archived: 'Archived. It is no longer shown and cannot be edited.',
  assessment: 'Assessment saved. A colleague now needs to review it before it counts.',
  facilities: 'Facilities saved.',
  paused: 'Sharing is paused. Nothing new can be sent in.',
  resumed: 'Sharing is open again.',
};

export function doneNotice(key: string | null): SafeHtml {
  const text = key ? DONE[key] : undefined;
  return text ? html`<div class="notice done" role="status"><strong>${text}</strong></div>` : raw('');
}

export function pageHead(title: string, actions?: SafeHtml): SafeHtml {
  return html`<div class="page-head"><h1>${title}</h1>${actions ? html`<div class="actions">${actions}</div>` : ''}</div>`;
}

export function crumbs(items: readonly { href?: string; label: string }[]): SafeHtml {
  return html`<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items.map((i, n) => (i.href && n < items.length - 1 ? html`<li><a href="${i.href}">${i.label}</a></li>` : html`<li><span aria-current="page">${i.label}</span></li>`))}</ol></nav>`;
}

export const badge = (text: string, kind: '' | 'good' | 'attention' = ''): SafeHtml => html`<span class="badge${kind ? ` ${kind}` : ''}">${text}</span>`;

/** What the public sees for a place, in plain words. */
export function placeStatusBadge(status: string, verification: string): SafeHtml {
  if (status === 'archived') return badge('Archived');
  if (status === 'draft') return badge('Draft: not public', 'attention');
  return verification === 'official' ? badge('Public: officially verified', 'good') : badge('Public: community place', 'good');
}

export const formStatus = (): SafeHtml => html`<div class="form-status" role="status" aria-live="polite" tabindex="-1" hidden></div><p class="reload" hidden><button type="button" class="btn secondary reload">Reload this page</button></p>`;

export function fieldError(path: string): SafeHtml {
  return html`<p class="field-error" data-error-for="${path}" role="alert" hidden></p>`;
}

export function textField(o: { name: string; label: string; value?: string; help?: string; type?: 'text' | 'date' | 'number'; kind?: 'int' | 'float'; empty?: 'null' | 'omit'; width?: string; id?: string; step?: string; maxlength?: number }): SafeHtml {
  const id = o.id ?? `f-${o.name.replaceAll('.', '-')}`;
  return html`<div class="field"><label for="${id}">${o.label}</label>${o.help ? html`<p class="help" id="${id}-help">${o.help}</p>` : ''}<input type="${o.type ?? 'text'}" id="${id}" name="${o.name}" value="${o.value ?? ''}"${o.help ? raw(` aria-describedby="${id}-help"`) : ''}${o.kind ? raw(` data-kind="${o.kind}"`) : ''}${o.empty ? raw(` data-empty="${o.empty}"`) : ''}${o.step ? raw(` step="${o.step}"`) : ''}${o.maxlength ? raw(` maxlength="${o.maxlength}"`) : ''} autocomplete="off">${fieldError(o.name)}</div>`;
}

export function textArea(o: { name: string; label: string; value?: string; help?: string; rows?: number; empty?: 'null' | 'omit'; id?: string }): SafeHtml {
  const id = o.id ?? `f-${o.name.replaceAll('.', '-')}`;
  return html`<div class="field"><label for="${id}">${o.label}</label>${o.help ? html`<p class="help" id="${id}-help">${o.help}</p>` : ''}<textarea id="${id}" name="${o.name}" rows="${o.rows ?? 3}"${o.help ? raw(` aria-describedby="${id}-help"`) : ''}${o.empty ? raw(` data-empty="${o.empty}"`) : ''}>${o.value ?? ''}</textarea>${fieldError(o.name)}</div>`;
}

export function selectField(o: { name: string; label: string; options: readonly { value: string; label: string }[]; value?: string; help?: string; id?: string; placeholder?: string }): SafeHtml {
  const id = o.id ?? `f-${o.name.replaceAll('.', '-')}`;
  return html`<div class="field"><label for="${id}">${o.label}</label>${o.help ? html`<p class="help" id="${id}-help">${o.help}</p>` : ''}<select id="${id}" name="${o.name}"${o.help ? raw(` aria-describedby="${id}-help"`) : ''}>${o.placeholder ? html`<option value="">${o.placeholder}</option>` : ''}${o.options.map((x) => html`<option value="${x.value}"${x.value === o.value ? raw(' selected') : ''}>${x.label}</option>`)}</select>${fieldError(o.name)}</div>`;
}

/** Radio choices drawn as the same calm chips as the public site. `kind="int"` makes the answer a number. */
export function chipRadios(o: { name: string; legend: string; options: readonly { value: string; label: string }[]; value: string; kind?: 'int'; help?: string; hideLegend?: boolean; idPrefix?: string }): SafeHtml {
  const p = o.idPrefix ?? `r-${o.name.replaceAll('.', '-')}`;
  return html`<fieldset class="field"><legend${o.hideLegend ? raw(' class="visually-hidden"') : ''}>${o.legend}</legend>${o.help ? html`<p class="help">${o.help}</p>` : ''}<div class="chips">${o.options.map((x, i) => html`<label class="chip" for="${p}-${i}"><input type="radio" id="${p}-${i}" name="${o.name}" value="${x.value}"${o.kind ? raw(` data-kind="${o.kind}"`) : ''}${x.value === o.value ? raw(' checked') : ''}><span>${x.label}</span></label>`)}</div>${fieldError(o.name)}</fieldset>`;
}

export function reasonSelect(name: string, label: string, codes: readonly string[], labels: Readonly<Record<string, string>>, value?: string): SafeHtml {
  return selectField({ name, label, value: value ?? codes[0] ?? '', options: codes.map((c) => ({ value: c, label: labels[c] ?? c })) });
}

export const versionField = (version: number): SafeHtml => html`<input type="hidden" name="expected_version" value="${version}" data-kind="int">`;

export const emptyState = (title: string, body: string): SafeHtml => html`<div class="empty empty-state"><p><strong>${title}</strong></p><p class="muted">${body}</p></div>`;
