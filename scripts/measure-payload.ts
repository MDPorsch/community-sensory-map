// Measures what visitors actually download (O04: initial page under 500 KB transferred, list read payload under 100 KB), raw
// and compressed, at the pilot start and at the ceiling, by running the REAL request handler over synthetic data. Local only;
// the figures are sizes of the response bodies, not network timings. Cloudflare compresses text responses on the wire, so
// the "transferred" columns use gzip and brotli at the levels Cloudflare uses by default (gzip 6, brotli 4).
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { handle } from '../apps/public/src/app.ts';
import { applyMigrations, openTestDb } from '../tests/integration/harness.ts';
import { seedVolume } from '../tests/integration/volume.ts';

const TODAY = new Date().toISOString().slice(0, 10);
const kb = (n: number): string => (n / 1024).toFixed(1);
const gz = (s: string): number => gzipSync(s, { level: 6 }).length;
const br = (s: string): number => brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length;

const env = (db: D1Database): Env =>
  ({ APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787', ADMIN_ORIGIN: 'http://localhost:8788', CITY_NAME: 'Example City', CITY_COUNTRY: 'Exampleland', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-30,10,-29,11]', PARTNER_NAME: 'Example Partner', SUPPORT_EMAIL: '', PRIVACY_EMAIL: '', TURNSTILE_SITE_KEY: '', MAPTILER_KEY: '', MAP_STYLE_ID: 'streets-v4', ENABLE_CONTRIBUTIONS: 'false', ENABLE_SUGGESTIONS: 'false', ENABLE_CORRECTIONS: 'false', ENABLE_COMMUNITY_LOCATIONS: 'false', LIST_CACHE_SECONDS: '0', DB: db }) as unknown as Env;

const rows: string[] = ['| Places | Response | Raw (KB) | gzip (KB) | brotli (KB) |', '|---:|---|---:|---:|---:|'];
const sizes: Record<string, { raw: number; gz: number }> = {};
for (const places of [15, 100, 250]) {
  const t = await openTestDb();
  try {
    await applyMigrations(t.db);
    await seedVolume(t.db, { locations: places, communityPerLocation: 80, officialLocations: Math.min(places, 15), officialPerLocation: 6, years: 2, today: TODAY });
    const e = env(t.db);
    const get = async (path: string): Promise<string> => {
      const res = await handle(new Request(`https://example.test${path}`), e);
      if (res.status !== 200) throw new Error(`${path}: ${res.status}`);
      return res.text();
    };
    const list = await get('/api/v1/locations');
    const page = await get('/');
    const profile = await get(`/locations/00000001-0000-4000-8000-000000000001`);
    for (const [name, body] of [['List data (/api/v1/locations)', list], ['Explore page (/), HTML', page], ['One place page, HTML', profile]] as const) {
      rows.push(`| ${places} | ${name} | ${kb(body.length)} | ${kb(gz(body))} | ${kb(br(body))} |`);
      sizes[`${places}:${name}`] = { raw: body.length, gz: gz(body) };
    }
  } finally {
    await t.dispose();
  }
}
process.stdout.write(`${rows.join('\n')}\n`);
