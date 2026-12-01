// Regenerates docs/screenshots/*.png from the REAL Worker with FICTIONAL fixture data (npm run docs:screenshots).
// Needs Playwright browsers (npx playwright install chromium). Output is committed so reports can show the interfaces.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { HOSTILE_ID, HOSTILE_SQL } from '../tests/fixtures/hostile.ts';
import { buildFixtures } from '../tests/fixtures/index.ts';
import { buildAssets, startServer } from '../tests/integration/server.ts';

const out = resolve(import.meta.dirname, '../docs/screenshots');
mkdirSync(out, { recursive: true });
const ids = buildFixtures().names as Record<string, string>;

interface Shot {
  file: string;
  path: string;
  width: number;
  height: number;
  scheme?: 'light' | 'dark';
  theme?: 'contrast';
  menu?: boolean;
  filters?: boolean;
}
const SHOTS: Shot[] = [
  { file: '01-explore-desktop-light.png', path: '/', width: 1280, height: 900 },
  { file: '02-explore-mobile-dark.png', path: '/', width: 360, height: 800, scheme: 'dark' },
  { file: '03-profile-desktop-light.png', path: `/locations/${ids['library']}`, width: 1280, height: 1500 },
  { file: '04-profile-closed-mobile-high-contrast.png', path: `/locations/${ids['hall']}`, width: 360, height: 1100, theme: 'contrast' },
  { file: '05-mobile-menu-open.png', path: '/guide', width: 360, height: 520, menu: true },
  { file: '06-profile-review-due-desktop.png', path: `/locations/${ids['park']}`, width: 1280, height: 900 },
  { file: '07-hostile-data-rendered-as-text.png', path: `/locations/${HOSTILE_ID}`, width: 1280, height: 500 },
  { file: '08-explore-filtered-desktop.png', path: '/', width: 1280, height: 1100, filters: true },
  { file: '09-explore-filtered-mobile.png', path: '/', width: 360, height: 900, filters: true },
];

buildAssets();
const server = await startServer({ extraSql: HOSTILE_SQL });
const browser = await chromium.launch();
try {
  for (const s of SHOTS) {
    const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, colorScheme: s.scheme ?? 'light', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    if (s.theme) await page.addInitScript(() => localStorage.setItem('sm-theme', 'contrast'));
    await page.goto(server.base + s.path);
    await page.waitForLoadState('networkidle');
    if (s.menu) await page.click('#menu-toggle');
    if (s.filters) {
      await page.getByRole('group', { name: 'Sound level', exact: true }).getByLabel('2: Quiet', { exact: true }).check();
      await page.waitForFunction(() => document.getElementById('result-count')?.textContent?.includes('match'));
    }
    await page.screenshot({ path: resolve(out, s.file) });
    await ctx.close();
    console.log('wrote', s.file);
  }
} finally {
  await browser.close();
  await server.stop();
}
