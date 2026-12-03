// npm run measure:map. Measures the two map renderers on the DEPLOYED staging site (the key works only on that address) in real
// Chromium: bytes, MapTiler request cost (free-plan weights), time to a usable map, memory, and what zoom and the hills view add.
// Prints a summary and writes screenshots and results to .wrangler/measure-map (git-ignored). Results: docs/MAPPING.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const env = Object.fromEntries(readFileSync(resolve(root, 'staging.env'), 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const origin = env.PUBLIC_ORIGIN;
const out = resolve(root, '.wrangler/measure-map');
mkdirSync(out, { recursive: true });
const RUNS = Number(process.env.RUNS ?? 3);
const profiles = {
  desktop: { viewport: { width: 1440, height: 900 }, dpr: 2, cpu: 1, net: { down: 25e6 / 8, up: 5e6 / 8, latency: 20 } },
  phone: { viewport: { width: 390, height: 844 }, dpr: 3, cpu: 4, net: { down: 4e6 / 8, up: 1e6 / 8, latency: 80 } },
};
// MapTiler free plan weights (pricing page, read 3 Dec 2026): vector tile 1, 256px raster 1, 512px raster 4; style JSON, TileJSON, fonts free.
const classify = (url) => {
  if (!url.startsWith('https://api.maptiler.com/')) return null;
  const u = new URL(url);
  if (/\/maps\/[^/]+\/style\.json/.test(u.pathname) || u.pathname.endsWith('/tiles.json') || u.pathname.startsWith('/fonts/') || u.pathname.startsWith('/sprites/') || u.pathname.startsWith('/resources/')) return { kind: 'free', cost: 0 };
  if (/\/maps\/[^/]+\/256\//.test(u.pathname)) return { kind: 'raster256', cost: 1 };
  if (/\/maps\/[^/]+\/\d+\/\d+\/\d+(@2x)?\.png/.test(u.pathname)) return { kind: 'raster512', cost: 4 };
  if (u.pathname.startsWith('/tiles/terrain-rgb') || u.pathname.endsWith('.webp')) return { kind: 'terrain', cost: 1 };
  if (u.pathname.startsWith('/tiles/')) return { kind: 'vector', cost: 1 };
  return { kind: 'other', cost: 0 };
};

async function run(browser, engine, name, p, { hills }) {
  const ctx = await browser.newContext({ viewport: p.viewport, deviceScaleFactor: p.dpr, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: p.net.down, uploadThroughput: p.net.up, latency: p.net.latency });
  if (p.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
  await cdp.send('Performance.enable');
  const reqs = new Map();
  let lastMt = 0; let pendingMt = 0;
  page.on('request', (r) => { reqs.set(r, { url: r.url(), bytes: 0 }); if (classify(r.url())) { pendingMt += 1; lastMt = Date.now(); } });
  page.on('requestfinished', async (r) => { const e = reqs.get(r); if (!e) return; try { const z = await r.sizes(); e.bytes = z.responseBodySize + z.responseHeadersSize; } catch { /* ignore */ } if (classify(e.url)) { pendingMt -= 1; lastMt = Date.now(); } });
  page.on('requestfailed', (r) => { const e = reqs.get(r); if (e && classify(e.url)) { pendingMt -= 1; lastMt = Date.now(); } });
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 120)); });
  page.on('pageerror', (e) => consoleErrors.push(String(e).slice(0, 120)));

  const quiet = async (minGap = 900, timeout = 60000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (pendingMt <= 0 && Date.now() - lastMt > minGap) return Date.now();
      await page.waitForTimeout(100);
    }
    return Date.now();
  };
  const summarise = () => {
    const mt = { raster512: 0, raster256: 0, vector: 0, terrain: 0, free: 0, other: 0 };
    let cost = 0; let mtBytes = 0; let total = 0; let jsBytes = 0; let cssBytes = 0;
    for (const r of reqs.values()) {
      total += r.bytes;
      const c = classify(r.url);
      if (c) { mt[c.kind] += 1; cost += c.cost; mtBytes += r.bytes; }
      else if (/\/assets\/(js|vendor\/maplibre\/maplibre-gl-worker)/.test(r.url)) jsBytes += r.bytes;
      else if (/\.css$/.test(r.url.split('?')[0])) cssBytes += r.bytes;
    }
    return { mt, cost, mtBytes, total, jsBytes, cssBytes };
  };

  const url = `${origin}/?engine=${engine}`;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForSelector(engine === 'gl' ? '#map button.pin, #map button.cluster' : '#map .leaflet-marker-icon, #map .leaflet-tile-loaded', { timeout: 90000 });
  const tPins = Date.now() - t0;
  const tQuiet = (await quiet()) - t0;
  const m = await cdp.send('Performance.getMetrics');
  const heap = m.metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? 0;
  const loaded = summarise();
  await page.screenshot({ path: `${out}/${engine}-${name}.png` });
  // zoom in twice
  const before = { cost: loaded.cost, bytes: loaded.mtBytes };
  for (let i = 0; i < 2; i += 1) { await page.locator('#map-zoom-in').click(); await page.waitForTimeout(400); }
  await quiet();
  const afterZoom = summarise();
  const zoom = { cost: afterZoom.cost - before.cost, bytes: afterZoom.mtBytes - before.bytes };
  let hillsInfo = null;
  if (hills && engine === 'gl') {
    const hb = page.locator('#map-hills');
    if (await hb.isVisible()) {
      const b0 = { cost: afterZoom.cost, bytes: afterZoom.mtBytes };
      const th = Date.now();
      await hb.click();
      await quiet(1200);
      const afterHills = summarise();
      hillsInfo = { ms: Date.now() - th, cost: afterHills.cost - b0.cost, bytes: afterHills.mtBytes - b0.bytes };
      await page.screenshot({ path: `${out}/gl-${name}-hills.png` });
    } else hillsInfo = { unavailable: true };
  }
  await ctx.close();
  return { engine, profile: name, tPins, tQuiet, heapMB: Math.round(heap / 1048576), ...loaded, zoom, hills: hillsInfo, errors: consoleErrors.slice(0, 3) };
}

const browser = await chromium.launch();
const results = [];
for (const engine of ['leaflet', 'gl']) {
  for (const [name, p] of Object.entries(profiles)) {
    for (let i = 0; i < RUNS; i += 1) {
      try {
        const r = await run(browser, engine, name, p, { hills: i === 0 });
        results.push(r);
        console.log(engine, name, `run ${i + 1}`, `pins ${r.tPins}ms quiet ${r.tQuiet}ms cost ${r.cost} mtBytes ${Math.round(r.mtBytes / 1024)}KB total ${Math.round(r.total / 1024)}KB js ${Math.round(r.jsBytes / 1024)}KB heap ${r.heapMB}MB zoom+${r.zoom.cost}`, JSON.stringify(r.mt), r.hills ? JSON.stringify(r.hills) : '', r.errors.length ? `ERRORS ${JSON.stringify(r.errors)}` : '');
      } catch (e) { console.log(engine, name, 'FAILED', String(e).slice(0, 160)); }
    }
  }
}
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
await browser.close();
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('\nMEDIANS');
for (const engine of ['leaflet', 'gl']) for (const name of Object.keys(profiles)) {
  const rs = results.filter((r) => r.engine === engine && r.profile === name);
  if (rs.length === 0) continue;
  console.log(engine.padEnd(8), name.padEnd(8), `to pins ${med(rs.map((r) => r.tPins))}ms | to quiet ${med(rs.map((r) => r.tQuiet))}ms | MapTiler cost ${med(rs.map((r) => r.cost))} | MapTiler ${Math.round(med(rs.map((r) => r.mtBytes)) / 1024)}KB | page total ${Math.round(med(rs.map((r) => r.total)) / 1024)}KB | map code ${Math.round(med(rs.map((r) => r.jsBytes)) / 1024)}KB | heap ${med(rs.map((r) => r.heapMB))}MB | zoom x2 +${med(rs.map((r) => r.zoom.cost))} units`);
}
