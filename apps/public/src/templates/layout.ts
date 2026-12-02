import { html, raw } from '../../../../packages/shared/src/html.ts';
import type { SafeHtml } from '../../../../packages/shared/src/html.ts';
import { icon } from '../../../../packages/shared/src/icons.ts';
import { FRAMEWORK_VERSION } from '../../../../packages/shared/src/framework.ts';
import type { PublicConfig } from '../../../../packages/shared/src/config.ts';

export interface PageOptions {
  /** Page name; the document title becomes "Page name | Sensory Map". */
  title: string;
  description?: string;
  config: PublicConfig;
  /** Current path, used for aria-current in the navigation. */
  path: string;
  main: SafeHtml;
  /** Extra same-origin scripts (module bundles) for this page. */
  scripts?: readonly string[];
}

/** Three destinations only. "Share an experience" appears only where sharing is switched on. */
function navFor(config: PublicConfig): readonly { href: string; label: string }[] {
  return [
    { href: '/', label: 'Explore' },
    { href: '/guide', label: 'How it works' },
    ...(config.flags.contributions ? [{ href: '/contribute', label: 'Share an experience' }] : []),
  ];
}

function current(path: string, href: string): string {
  const active = href === '/' ? path === '/' || path.startsWith('/locations/') : href === '/contribute' ? path.startsWith('/contribute') : path === href;
  return active ? ' aria-current="page"' : '';
}

export function layout(o: PageOptions): string {
  const { config } = o;
  const doc = html`<!doctype html>
<html lang="en-GB" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title} | Sensory Map</title>
${o.description ? html`<meta name="description" content="${o.description}">` : ''}
${config.appEnv === 'production' ? '' : raw('<meta name="robots" content="noindex, nofollow">')}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/styles.css">
<script src="/assets/js/theme-init.js"></script>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
${config.appEnv === 'staging' ? html`<p class="env-banner" role="note">Test version: this site is still being tested. The information comes from each venue's own pages and may be out of date, and nothing has been assessed yet. Please check with the venue before you travel.</p>` : ''}
<header class="site-header" id="site-header">
  <div class="container">
    <a class="brand" href="/"><span class="ico">${icon('leaf', 22)}</span><span>Sensory Map</span></a>
    <button type="button" class="btn secondary menu-toggle js-only" id="menu-toggle" aria-expanded="false" aria-controls="site-menu">${icon('menu', 20)}<span>Menu</span></button>
    <div class="site-menu" id="site-menu">
      <nav class="site-nav" aria-label="Main">
        <ul>${navFor(config).map((n) => raw(`<li><a href="${n.href}"${current(o.path, n.href)}>${n.label}</a></li>`))}</ul>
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
${o.main}
  </div>
</main>
<footer class="site-footer">
  <div class="container">
    <ul>
      <li><a href="/about">About</a></li>
      <li><a href="/guide">How ratings work</a></li>
      <li><a href="/accessibility">Accessibility</a></li>
      <li><a href="/privacy">Privacy</a></li>
      <li><a href="/contact">Contact</a></li>
    </ul>
    <p>${config.partnerName ? html`Sensory Map is run with ${config.partnerName}.` : 'Sensory Map is a pilot project.'} Information comes from recorded visits and is not a guarantee. Rating framework version ${FRAMEWORK_VERSION}.</p>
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
