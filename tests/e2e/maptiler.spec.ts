// The real-tiles path in a browser against a Worker that has a (fictional) MapTiler key. The tile host is intercepted, so
// nothing leaves this machine: proves the request shape, the visible attribution, keyboard-reachable pins, the list as the
// complete alternative, and a plain message with a retry when tiles are refused (key restricted, quota used up, offline).
import { startServer } from '../integration/server.ts';
import type { Server } from '../integration/server.ts';
import { axeViolations, expect, test } from './support.ts';

const KEY = 'TEST-KEY-NOT-REAL';
// a 1x1 grey PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test.describe.configure({ mode: 'serial' });
let server: Server;
test.beforeAll(async () => {
  server = await startServer({ vars: { MAPTILER_KEY: KEY } });
});
test.afterAll(async () => {
  await server?.stop();
});

test('tiles are requested in the configured style with the key, attribution is visible, pins work, and axe is clean', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://api.maptiler.com/**', (route) => {
    if (route.request().url().includes('/maps/')) requests.push(route.request().url()); // the MapTiler logo is requested too: not a tile
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(`${server.base}/`);
  await expect(page.locator('#map .leaflet-tile-pane img').first()).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  for (const url of requests) expect(url).toMatch(/^https:\/\/api\.maptiler\.com\/maps\/streets-v4\/256\/\d+\/\d+\/\d+\.png\?key=TEST-KEY-NOT-REAL$/);
  const attribution = page.locator('.leaflet-control-attribution');
  await expect(attribution).toContainText('MapTiler');
  await expect(attribution).toContainText('OpenStreetMap contributors');
  await expect(attribution.getByRole('link', { name: /OpenStreetMap contributors/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
  await expect(page.locator('#map-status')).toBeHidden();
  const pins = page.locator('#map .leaflet-marker-icon');
  await expect(pins).toHaveCount(9);
  await expect(pins.first()).toHaveAttribute('role', 'button');
  await expect(pins.first()).toHaveAttribute('aria-label', /Show this place in the list/);
  expect(await axeViolations(page)).toEqual([]);
});

test('refused tiles (restricted key, quota used, offline) give a plain message and a retry; the list and the pins still work', async ({ page }) => {
  let refuse = true;
  await page.route('https://api.maptiler.com/**', (route) => (refuse ? route.fulfill({ status: 403, body: 'Forbidden' }) : route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } })));
  await page.goto(`${server.base}/`);
  const status = page.locator('#map-status');
  await expect(status).toContainText('The map pictures could not load. The pins and the list still work.');
  expect(await page.locator('#results > li:not([hidden])').count()).toBe(9);
  await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(9);
  expect(await axeViolations(page)).toEqual([]);
  refuse = false;
  await status.getByRole('button', { name: 'Try again' }).click();
  await expect(status).toBeHidden();
});

test('the page shows the list first when the map is switched off with Map | List, and never needs the map', async ({ page }) => {
  await page.route('https://api.maptiler.com/**', (route) => route.abort());
  await page.goto(`${server.base}/`);
  await page.getByRole('link', { name: 'Skip the map and go to the list' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#results > li').first()).toBeVisible();
});
