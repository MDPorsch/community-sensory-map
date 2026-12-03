// The shared layout, measured with the real rectangles of the real elements (not eyeballed): on a desktop the list and the map
// are one grid with the same top and bottom edges and the intended gap; the map never changes size with the results; every page
// shares the same header, gutters and footer edges; nothing overflows sideways at any of the nine widths; and controls never
// overlap. Rendered pixels are judged separately, in the screenshots reviewed by a person.
import type { Page } from '@playwright/test';
import { expect, ids, openExplore, test } from './support.ts';

interface Box { x: number; y: number; w: number; h: number }
const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const WIDTHS = [1920, 1440, 1280, 1024, 768, 430, 390, 360, 320] as const;
const heightFor = (w: number): number => (w >= 1024 ? 900 : w >= 600 ? 1024 : 800);

test.describe('desktop: the list and the map are one aligned grid', () => {
  for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 800], [1024, 768]] as const) {
    test(`at ${w}x${h} the panels share their top and bottom edges, keep the gap and a one-third to two-thirds split`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await openExplore(page);
      await expect(page.locator('#map')).toBeVisible();
      const rail = await box(page, '.rail');
      const map = await box(page, '.map-pane');
      expect(Math.abs(rail.y - map.y), 'top edges').toBeLessThanOrEqual(1);
      expect(Math.abs(rail.y + rail.h - (map.y + map.h)), 'bottom edges').toBeLessThanOrEqual(1);
      expect(Math.abs(map.x - (rail.x + rail.w) - 24), 'the gap').toBeLessThanOrEqual(1);
      const total = rail.w + 24 + map.w;
      expect(rail.w / total, 'the list is about a third').toBeGreaterThan(0.3);
      expect(rail.w / total).toBeLessThan(0.37);
      const bar = await box(page, '.explore-bar');
      expect(Math.abs(bar.x - rail.x), 'the toolbar spans both panels').toBeLessThanOrEqual(1);
      expect(Math.abs(bar.x + bar.w - (map.x + map.w))).toBeLessThanOrEqual(1);
      const radii = await page.evaluate(() => ['.rail', '.map-pane'].map((s) => getComputedStyle(document.querySelector(s) as Element).borderTopLeftRadius));
      expect(radii[0]).toBe(radii[1]); // the same outer corner radius
    });
  }

  test('the map keeps its size however many places match, and the list scrolls inside its own panel', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openExplore(page);
    const before = await box(page, '.map-pane');
    await page.getByRole('searchbox', { name: 'Search by name or type of place' }).fill('library');
    await expect(page.locator('#result-count')).toContainText('match');
    expect(await box(page, '.map-pane')).toEqual(before);
    await page.getByRole('searchbox', { name: 'Search by name or type of place' }).fill('zzzz');
    await expect(page.locator('#no-match')).toBeVisible();
    expect(await box(page, '.map-pane')).toEqual(before);
    await page.getByRole('searchbox', { name: 'Search by name or type of place' }).fill('');
    await expect(page.locator('#result-count')).toHaveText(/places$/);
    const scrolls = await page.evaluate(() => { const el = document.querySelector('.rail-scroll') as HTMLElement; return el.scrollHeight > el.clientHeight; });
    expect(scrolls).toBe(true);
    const rail = await box(page, '.rail-scroll');
    await page.mouse.move(rail.x + rail.w / 2, rail.y + rail.h / 2);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => (document.querySelector('.rail-scroll') as HTMLElement).scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY), 'the list scrolled, not the page').toBe(0);
  });

  test('opening Preferences moves nothing: the panels keep their places', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openExplore(page);
    const [rail, map] = [await box(page, '.rail'), await box(page, '.map-pane')];
    await page.getByRole('button', { name: /^Preferences/ }).click();
    await expect(page.locator('#prefs')).toBeVisible();
    expect(await box(page, '.rail')).toEqual(rail);
    expect(await box(page, '.map-pane')).toEqual(map);
  });
});

test.describe('tablet and phone: stacked, aligned to the same edges', () => {
  for (const w of [768, 430, 390, 360, 320]) {
    test(`at ${w}px the map is as wide as the toolbar, the preview slot sits inside the map panel, and controls do not overlap`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: heightFor(w) });
      await openExplore(page);
      await expect(page.locator('#map')).toBeVisible();
      const bar = await box(page, '.explore-bar');
      const map = await box(page, '.map-pane');
      expect(Math.abs(bar.x - map.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(bar.w - map.w)).toBeLessThanOrEqual(1);
      const slot = await box(page, '.peek-slot');
      expect(slot.x).toBeGreaterThanOrEqual(map.x - 1);
      expect(slot.x + slot.w).toBeLessThanOrEqual(map.x + map.w + 1);
      const parts = [await box(page, '#q'), await box(page, '#view-switch'), await box(page, '#prefs-toggle')];
      for (let i = 0; i < parts.length; i += 1) for (let j = i + 1; j < parts.length; j += 1) expect(overlaps(parts[i] as Box, parts[j] as Box), `controls ${i} and ${j}`).toBe(false);
    });
  }
});

test.describe('every page shares one header, one set of gutters and one footer', () => {
  const routes = ['/', '/guide', '/about', '/privacy', '/accessibility', '/contact'];
  for (const w of WIDTHS) {
    test(`at ${w}px: the same edges on every page, and no sideways overflow`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: heightFor(w) });
      const all = [...routes, `/locations/${ids['library']}`, `/contribute/${ids['library']}`, `/locations/${ids['leisure']}`];
      const edges: string[] = [];
      for (const path of all) {
        await page.goto(path);
        const m = await page.evaluate(() => {
          const r = (s: string) => { const b = (document.querySelector(s) as HTMLElement).getBoundingClientRect(); return [Math.round(b.left * 10) / 10, Math.round(b.width * 10) / 10]; };
          return { header: r('.site-header .wrap'), main: r('main .wrap'), footer: r('.site-footer .wrap'), overflow: document.documentElement.scrollWidth - innerWidth };
        });
        expect(m.overflow, `${path} overflows sideways`).toBeLessThanOrEqual(0);
        expect(m.header, `${path}: header and main share edges`).toEqual(m.main);
        expect(m.footer, `${path}: footer and main share edges`).toEqual(m.main);
        edges.push(JSON.stringify(m.header));
      }
      expect(new Set(edges).size, 'one set of gutters on every page').toBe(1);
      const gutter = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.site-header .wrap') as Element).paddingLeft));
      expect(gutter).toBe(w >= 1024 ? 32 : w >= 640 ? 24 : 16);
    });
  }

  test('a place page and the share form start on the same left edge as the header on a desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of [`/contribute/${ids['library']}`, '/guide']) {
      await page.goto(path);
      expect(Math.abs((await box(page, '.brand')).x - (await box(page, 'main h1')).x), path).toBeLessThanOrEqual(1);
    }
    await page.goto(`/locations/${ids['library']}`);
    expect(Math.abs((await box(page, '.brand')).x - (await box(page, '.profile-media')).x), 'the photograph starts on the gutter').toBeLessThanOrEqual(1);
  });
});
