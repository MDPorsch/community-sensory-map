// Regenerates docs/screenshots/*.png from the REAL Worker with FICTIONAL fixture data (npm run docs:screenshots).
// Needs Playwright browsers (npx playwright install chromium). Output is committed so reports can show the interfaces.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { HOSTILE_SQL } from '../tests/fixtures/hostile.ts';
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
  full?: boolean;
  /** After load: open Preferences and choose Quiet sound. */
  preferences?: boolean;
  /** After load: choose the first pin with the keyboard (shows the place over the map on a phone). */
  pin?: boolean;
}
const SHOTS: Shot[] = [
  { file: '01-home-map-desktop.png', path: '/', width: 1280, height: 820 },
  { file: '02-home-map-mobile.png', path: '/', width: 390, height: 844, pin: true },
  { file: '03-home-preferences-desktop.png', path: '/', width: 1280, height: 900, preferences: true },
  { file: '04-profile-desktop.png', path: `/locations/${ids['hall']}`, width: 1280, height: 1500, full: true },
  { file: '05-profile-mobile-dark.png', path: `/locations/${ids['library']}`, width: 390, height: 844, scheme: 'dark', full: true },
  { file: '06-share-mobile.png', path: `/contribute/${ids['library']}`, width: 390, height: 844, full: true },
  { file: '07-home-mobile-high-contrast.png', path: '/', width: 390, height: 844, theme: 'contrast' },
];

buildAssets();
const server = await startServer({ extraSql: HOSTILE_SQL, sharing: true });
const browser = await chromium.launch();
try {
  for (const s of SHOTS) {
    const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, colorScheme: s.scheme ?? 'light', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    if (s.theme) await page.addInitScript(() => localStorage.setItem('sm-theme', 'contrast'));
    await page.goto(server.base + s.path);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    if (s.preferences) {
      await page.getByRole('button', { name: /^Preferences/ }).click();
      await page.getByRole('group', { name: 'Sound', exact: true }).getByLabel('Quiet', { exact: true }).check();
      await page.waitForFunction(() => document.getElementById('result-count')?.textContent?.includes('match'));
    }
    if (s.pin) {
      await page.getByRole('button', { name: /^Fictional Orchard Park/ }).focus();
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(out, s.file), fullPage: s.full ?? false });
    await ctx.close();
    console.log('wrote', s.file);
  }
} finally {
  await browser.close();
  await server.stop();
}
