// npm run docs:screenshots:redesign: screenshots of the redesigned product from real browsers, against a running demonstration
// (`npm run demo`; public 127.0.0.1:8787, team area 127.0.0.1:8788). Writes the curated set to docs/screenshots/redesign and the full
// width x appearance matrix to .wrangler/screenshots-matrix (git-ignored) for a person to review. Everything shown is simulated
// evidence on real places: the demonstration says so on every page.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const pub = process.env.DEMO_PUBLIC ?? 'http://127.0.0.1:8787';
const adm = process.env.DEMO_ADMIN ?? 'http://127.0.0.1:8788';
const curated = resolve(root, 'docs/screenshots/redesign');
const matrix = resolve(root, '.wrangler/screenshots-matrix');
mkdirSync(curated, { recursive: true });
mkdirSync(matrix, { recursive: true });

const WIDTHS = [1920, 1440, 1280, 1024, 768, 430, 390, 360, 320];
const heightFor = (w) => (w >= 1024 ? 900 : w >= 600 ? 1024 : 800);
const browser = await chromium.launch();
const open = async (w, h, theme, scale = 1) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  if (theme) await ctx.addInitScript((t) => localStorage.setItem('sm-theme', t), theme);
  return ctx;
};
const settle = (p) => p.waitForTimeout(1800);
const ids = await (async () => {
  const c = await open(1280, 800);
  const p = await c.newPage();
  const body = await (await p.request.get(`${pub}/api/v1/locations`)).json();
  await c.close();
  const by = (name) => body.data.locations.find((l) => l.name.startsWith(name))?.id;
  return { eldon: by('Eldon'), baltic: by('Baltic'), glass: by('The Glasshouse'), shipley: by('Shipley'), life: by('Life') };
})();

// ---- The full matrix: Explore and a profile, every width, light / dark / high contrast ------------------------------------------------------
for (const theme of ['light', 'dark', 'contrast']) {
  for (const w of WIDTHS) {
    const ctx = await open(w, heightFor(w), theme);
    const p = await ctx.newPage();
    await p.goto(`${pub}/`); await settle(p);
    await p.screenshot({ path: `${matrix}/explore-${theme}-${w}.png` });
    if (theme === 'light') {
      await p.goto(`${pub}/locations/${ids.glass}`); await settle(p);
      await p.screenshot({ path: `${matrix}/profile-${theme}-${w}.png`, fullPage: true });
      await p.goto(`${pub}/contribute/${ids.baltic}`); await settle(p);
      await p.screenshot({ path: `${matrix}/share-${theme}-${w}.png`, fullPage: true });
    }
    await ctx.close();
  }
}

// ---- The curated set ----------------------------------------------------------------------------------------------------------------------------
const shot = async (name, w, h, fn, { theme = 'light', full = false, scale = 1 } = {}) => {
  const ctx = await open(w, h, theme, scale);
  const p = await ctx.newPage();
  await fn(p);
  await p.screenshot({ path: `${curated}/${name}.png`, fullPage: full });
  await ctx.close();
};
await shot('explore-desktop-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); });
await shot('explore-desktop-1920', 1920, 1080, async (p) => { await p.goto(`${pub}/`); await settle(p); });
await shot('explore-desktop-preferences-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); await p.getByRole('button', { name: /^Preferences/ }).click(); await p.getByRole('group', { name: 'Sound' }).getByLabel('Quiet').check().catch(() => {}); });
await shot('explore-desktop-selected-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); await p.locator('#map button.pin').first().click(); await p.waitForTimeout(500); });
await shot('explore-tablet-768', 768, 1024, async (p) => { await p.goto(`${pub}/`); await settle(p); });
await shot('explore-mobile-390', 390, 844, async (p) => { await p.goto(`${pub}/`); await settle(p); }, { scale: 2 });
await shot('explore-mobile-selected-390', 390, 844, async (p) => { await p.goto(`${pub}/`); await settle(p); await p.locator('#map button.pin').first().click(); await p.waitForTimeout(600); }, { scale: 2 });
await shot('explore-mobile-list-390', 390, 844, async (p) => { await p.goto(`${pub}/`); await settle(p); await p.locator('#view-list').click(); await p.waitForTimeout(500); }, { scale: 2 });
await shot('explore-empty-search-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); await p.getByRole('searchbox').fill('zzzz'); await p.waitForTimeout(600); });
await shot('explore-dark-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); }, { theme: 'dark' });
await shot('explore-contrast-1440', 1440, 900, async (p) => { await p.goto(`${pub}/`); await settle(p); }, { theme: 'contrast' });
await shot('profile-desktop-1440', 1440, 900, async (p) => { await p.goto(`${pub}/locations/${ids.glass}`); await settle(p); }, { full: true });
await shot('profile-mobile-390', 390, 844, async (p) => { await p.goto(`${pub}/locations/${ids.glass}`); await settle(p); }, { full: true, scale: 2 });
await shot('profile-dark-1440', 1440, 900, async (p) => { await p.goto(`${pub}/locations/${ids.eldon}`); await settle(p); }, { theme: 'dark', full: true });
await shot('profile-venue-only-1440', 1440, 900, async (p) => { await p.goto(`${pub}/locations/${ids.life}`); await settle(p); }, { full: true });
await shot('share-desktop-1440', 1440, 900, async (p) => { await p.goto(`${pub}/contribute/${ids.baltic}`); await settle(p); }, { full: true });
await shot('share-mobile-390', 390, 844, async (p) => { await p.goto(`${pub}/contribute/${ids.baltic}`); await settle(p); }, { full: true, scale: 2 });
await shot('share-error-1440', 1440, 900, async (p) => { await p.goto(`${pub}/suggest`); await settle(p); await p.getByRole('button', { name: 'Send' }).click(); await p.waitForTimeout(500); });
await shot('share-confirmation-1440', 1440, 900, async (p) => { await p.goto(`${pub}/contribute/${ids.baltic}`); await settle(p); await p.getByLabel('Quiet', { exact: true }).first().check(); await p.getByRole('button', { name: 'Send' }).click(); await p.waitForSelector('#sent:not([hidden])'); await p.waitForTimeout(400); });
const staffShot = async (name, w, h, path, theme = 'light') => {
  const ctx = await open(w, h, theme);
  const p = await ctx.newPage();
  await p.goto(`${adm}/`);
  await p.locator('form[action="/__test/login"] button').first().click();
  await p.waitForTimeout(1200);
  await p.goto(`${adm}${path}`); await settle(p);
  await p.screenshot({ path: `${curated}/${name}.png`, fullPage: true });
  await ctx.close();
};
await staffShot('team-todo-1440', 1440, 900, '/');
await staffShot('team-queue-1440', 1440, 900, '/review/contributions');
await staffShot('team-places-1440', 1440, 900, '/places');
await staffShot('team-todo-mobile-390', 390, 844, '/');
await browser.close();
console.log(`Wrote ${curated} and ${matrix}`);
