// The parts of every page that must be IDENTICAL on the public site and in the team area: the banner for pages that are not the
// finished product, the header (brand, navigation, appearance) and the footer's wrapper. One implementation, used by both Workers.
import { html, raw } from './html.ts';
import type { SafeHtml } from './html.ts';
import { BRAND_NAME, brandMark } from './brand.ts';
import { icon } from './icons.ts';

export type EnvKind = 'production' | 'staging' | 'local' | 'test';

/** One short line where the content is not the finished product. Null in production, and on a local or test run that is not a demonstration. */
export function envBanner(env: EnvKind, demo: boolean, area: 'public' | 'team'): SafeHtml | null {
  const where = area === 'team' ? ' This is the team area.' : '';
  if (demo) return html`<p class="env-banner" role="note">${icon('info', 16)}<span><strong>Demonstration version</strong> — real locations, simulated ratings and visitor experiences.${where}</span></p>`;
  if (env === 'staging') {
    return area === 'team'
      ? html`<p class="env-banner" role="note">${icon('info', 16)}<span><strong>Test version.</strong> This is the test team area, not the live service.</span></p>`
      : html`<p class="env-banner" role="note">${icon('info', 16)}<span><strong>Test version.</strong> Real places and venue information; nothing has been assessed yet.</span></p>`;
  }
  return null;
}

export interface NavItem {
  href: string;
  label: string;
  current: boolean;
}

export function appearanceControl(): SafeHtml {
  return html`<div class="appearance js-only">
        <label for="theme">Appearance</label>
        <select id="theme" name="theme">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="contrast">High contrast</option>
        </select>
      </div>`;
}

/** The header: brand, the main navigation and the appearance choice, in the same places on every page of both Workers. */
export function siteHeader(nav: readonly NavItem[], tag: string | null = null): SafeHtml {
  return html`<header class="site-header" id="site-header">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${BRAND_NAME}, home">${brandMark(36)}<span class="word">${BRAND_NAME}</span></a>
    ${tag ? html`<span class="staff-tag">${tag}</span>` : ''}
    <button type="button" class="btn secondary small menu-toggle js-only" id="menu-toggle" aria-expanded="false" aria-controls="site-menu">${icon('menu', 20)}<span>Menu</span></button>
    <div class="site-menu" id="site-menu">
      <nav class="site-nav" aria-label="Main">
        <ul>${nav.map((n) => raw(`<li><a href="${n.href}"${n.current ? ' aria-current="page"' : ''}>${n.label}</a></li>`))}</ul>
      </nav>
      ${appearanceControl()}
    </div>
  </div>
</header>`;
}

export const headLinks = (): SafeHtml => raw(
  '<meta name="theme-color" content="#214C46">\n<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">\n<link rel="icon" href="/assets/favicon-64.png" type="image/png" sizes="64x64">\n<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">\n<link rel="manifest" href="/manifest.webmanifest">',
);
