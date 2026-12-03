// The vector map (MapLibre): pins are real buttons with names, overlapping pins group, the map is driven by ordinary buttons, it
// never moves by itself, and when it cannot run (no WebGL, refused tiles) the list carries on. Chromium only: it is the engine with
// a software WebGL renderer on every machine the suite runs on.
import type { Page } from '@playwright/test';
import { expect, openExplore as openLeaflet, test } from './support.ts';

test.skip(({ browserName }) => browserName !== 'chromium', 'the vector map is exercised on Chromium');
void openLeaflet;

async function openGl(page: Page): Promise<void> {
  await page.goto('/?engine=gl');
  await expect(page.locator('#map-pane')).toHaveAttribute('data-engine', 'gl');
  await expect(page.locator('#map canvas.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('#map-loading')).toBeHidden();
  await expect.poll(() => page.locator('#map button.pin, #map button.cluster').count()).toBeGreaterThan(0);
}
const represented = (page: Page): Promise<number> =>
  page.evaluate(() => {
    let n = document.querySelectorAll('#map button.pin').length;
    for (const c of Array.from(document.querySelectorAll('#map button.cluster'))) n += Number(c.textContent);
    return n;
  });

test.describe('the vector map', () => {
  test('draws a canvas, names every pin, and groups overlapping pins without losing a place', async ({ page }) => {
    await openGl(page);
    expect(await represented(page)).toBe(10);
    for (const pin of await page.locator('#map button.pin').all()) await expect(pin).toHaveAttribute('aria-label', /, .+\. Show this place in the list$/);
    for (const c of await page.locator('#map button.cluster').all()) await expect(c).toHaveAttribute('aria-label', /places close together: .+Zoom in to see them separately$/);
  });

  test('a pin is a keyboard target: Enter previews the place and highlights it in the list, and the preview can be closed', async ({ page }) => {
    await openGl(page);
    const pin = page.locator('#map button.pin').first();
    await pin.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#peek .place')).toHaveCount(1);
    await expect(page.locator('#peek-hint')).toBeHidden();
    await expect(page.locator('#results li.selected')).toHaveCount(1);
    await expect(page.locator('#map button.pin.selected')).toHaveCount(1);
    await page.getByRole('button', { name: 'Close preview' }).click();
    await expect(page.locator('#peek .place')).toHaveCount(0);
    await expect(page.locator('#map button.pin.selected')).toHaveCount(0);
  });

  test('zoom buttons separate groups, the frame button returns to the whole area, and nothing moves by itself', async ({ page }) => {
    await openGl(page);
    const start = await page.locator('#map button.pin').count();
    await page.waitForTimeout(1500);
    expect(await page.locator('#map button.pin').count(), 'the map did not move by itself').toBe(start);
    for (let i = 0; i < 4; i += 1) {
      await page.locator('#map-zoom-in').click();
      await page.waitForTimeout(350);
    }
    const zoomed = await page.locator('#map button.pin').count();
    expect(zoomed).toBeGreaterThanOrEqual(start);
    await page.locator('#map-fit').click();
    await page.waitForTimeout(500);
    expect(await represented(page)).toBe(10);
    expect(await page.locator('#map button.pin').count()).toBe(start);
  });

  test('has no hills control where hills are not available (the placeholder map)', async ({ page }) => {
    await openGl(page);
    await expect(page.locator('#map-hills')).toBeHidden();
  });

  test('without WebGL the same page falls back to the raster map, with the same pins and the same list', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
        return (original as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
      } as typeof original;
    });
    await page.goto('/?engine=gl');
    await expect(page.locator('#map.leaflet-container')).toBeVisible();
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(10);
    await expect(page.locator('#map-status')).toBeHidden();
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
  });

  test('refused map data gives a plain message and keeps the pins and the list', async ({ page }) => {
    await page.route('**/?engine=gl', async (route) => {
      if (route.request().resourceType() !== 'document') return route.continue();
      const res = await route.fetch();
      const html = (await res.text()).replace('data-mode="mock" data-engine="gl" data-key=""', 'data-mode="maptiler" data-engine="gl" data-key="TEST-KEY-NOT-REAL"');
      const csp = (res.headers()['content-security-policy'] ?? '').replace("img-src 'self' data:", "img-src 'self' data: https://api.maptiler.com");
      await route.fulfill({ response: res, body: html, headers: { ...res.headers(), 'content-security-policy': csp } });
    });
    await page.route('https://api.maptiler.com/**', (route) => route.fulfill({ status: 403, body: 'Forbidden', headers: { 'access-control-allow-origin': '*' } }));
    await page.goto('/?engine=gl');
    await expect(page.locator('#map-status')).toContainText('The map pictures could not load. The pins and the list still work.');
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
    await expect.poll(() => represented(page)).toBe(10);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
