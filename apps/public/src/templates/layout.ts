import { html, raw } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { BRAND_NAME } from '../../../../packages/shared/src/brand.ts';
import { envBanner, headLinks, siteHeader } from '../../../../packages/shared/src/chrome.ts';
import { FRAMEWORK_VERSION } from '../../../../packages/shared/src/framework.ts';
import type { PublicConfig } from '../../../../packages/shared/src/config.ts';

/**
 * How the page fills the shared grid: `workspace` is the Explore workspace (the page is one aligned panel pair), `narrow` is a
 * readable column that starts on the same left edge as the header, `grid` hands the 4/8/12-column grid to the page itself.
 */
export type PageWidth = 'workspace' | 'narrow' | 'grid';

export interface PageOptions {
  /** Page name; the document title becomes "Page name | Tyne & Sense". */
  title: string;
  description?: string;
  config: PublicConfig;
  /** Current path, used for aria-current in the navigation. */
  path: string;
  main: SafeHtml;
  /** Extra same-origin scripts (module bundles) for this page. */
  scripts?: readonly string[];
  width?: PageWidth;
}

/** Three destinations only. "Share an experience" appears only where sharing is switched on. */
function navFor(config: PublicConfig): readonly { href: string; label: string }[] {
  return [
    { href: '/', label: 'Explore' },
    { href: '/guide', label: 'How it works' },
    ...(config.flags.contributions ? [{ href: '/contribute', label: 'Share' }] : []),
  ];
}

function current(path: string, href: string): string {
  const active = href === '/' ? path === '/' || path.startsWith('/locations/') : href === '/contribute' ? path.startsWith('/contribute') : path === href;
  return active ? ' aria-current="page"' : '';
}

export const bannerFor = (config: PublicConfig): SafeHtml | null => envBanner(config.appEnv, config.demo, 'public');

export function layout(o: PageOptions): string {
  const { config } = o;
  const banner = bannerFor(config);
  const width: PageWidth = o.width ?? 'narrow';
  const content = width === 'workspace' ? o.main : width === 'grid' ? html`<div class="grid">${o.main}</div>` : html`<div class="grid"><div class="page-narrow">${o.main}</div></div>`;
  const doc = html`<!doctype html>
<html lang="en-GB" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title} | ${BRAND_NAME}</title>
${o.description ? html`<meta name="description" content="${o.description}">` : ''}
${config.appEnv === 'production' ? '' : raw('<meta name="robots" content="noindex, nofollow">')}
${headLinks()}
<link rel="stylesheet" href="/assets/css/styles.css">
<script src="/assets/js/theme-init.js"></script>
</head>
<body${banner ? ' class="has-banner"' : ''}>
<a class="skip-link" href="#main">Skip to main content</a>
${banner ?? ''}
${siteHeader(navFor(config).map((n) => ({ ...n, current: current(o.path, n.href) !== '' })))}
<main id="main" tabindex="-1"${width === 'workspace' ? ' class="workspace-page"' : ''}>
  <div class="wrap">
${content}
  </div>
</main>
<footer class="site-footer">
  <div class="wrap">
    <ul>
      <li><a href="/about">About</a></li>
      <li><a href="/guide">How ratings work</a></li>
      <li><a href="/accessibility">Accessibility</a></li>
      <li><a href="/privacy">Privacy</a></li>
      <li><a href="/contact">Contact</a></li>
    </ul>
    <p>${config.partnerName ? html`${BRAND_NAME} is run with ${config.partnerName}.` : html`${BRAND_NAME} is a pilot project.`} Information comes from recorded visits and venues' own pages and is not a guarantee. Rating framework version ${FRAMEWORK_VERSION}.</p>
  </div>
</footer>
<script src="/assets/js/theme.js" defer></script>
<script src="/assets/js/menu.js" defer></script>
${(o.scripts ?? []).map((s) => raw(`<script type="module" src="${s}"></script>`))}
</body>
</html>
`;
  return doc.toString();
}
