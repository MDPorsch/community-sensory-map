// The real map provider path, prepared before any account exists: with a MAPTILER_KEY configured the Explore page asks for
// real tiles and ONLY that route's content-security-policy allows the tile host; without a key a clearly labelled local
// placeholder is used and nothing is allowed. A fictional key is used; no request ever leaves this machine.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures } from '../fixtures/index.ts';
import { buildAssets, startServer } from './server.ts';
import type { Server } from './server.ts';

const lib = buildFixtures().names['library'] as string;
const KEY = 'TEST-KEY-NOT-REAL';
let withKey: Server;
let without: Server;

beforeAll(async () => {
  buildAssets();
  without = await startServer();
  try {
    withKey = await startServer({ vars: { MAPTILER_KEY: KEY, MAP_STYLE_ID: 'streets-v4' } });
  } catch (e) {
    await without.stop();
    throw e;
  }
}, 240_000);
afterAll(async () => {
  await Promise.all([withKey?.stop(), without?.stop()]);
});

const csp = async (s: Server, path: string): Promise<string> => (await fetch(`${s.base}${path}`)).headers.get('content-security-policy') ?? '';

describe('with a MapTiler key', () => {
  it('Explore asks for real tiles in the configured style, and only that page may load them', async () => {
    const html = await (await fetch(`${withKey.base}/`)).text();
    expect(html).toContain('data-mode="maptiler"');
    expect(html).toContain(`data-key="${KEY}"`);
    expect(html).toContain('data-style="streets-v4"');
    expect(html).not.toContain('Placeholder map');
    const home = await csp(withKey, '/');
    expect(home).toContain("img-src 'self' data: https://api.maptiler.com");
    expect(home).toContain("connect-src 'self' https://api.maptiler.com");
    expect(home).not.toContain('*');
    for (const path of ['/guide', '/about', '/privacy', `/locations/${lib}`, '/api/v1/locations', '/no-such-page']) {
      const policy = await csp(withKey, path);
      expect(policy, path).not.toContain('maptiler');
      expect(policy, path).toContain("img-src 'self' data:");
    }
  });
  it('the key appears only where the map needs it, never in places, profiles or other pages', async () => {
    for (const path of ['/guide', '/about', `/locations/${lib}`, '/api/v1/locations', '/api/v1/locations.geojson', `/api/v1/locations/${lib}`]) {
      expect(await (await fetch(`${withKey.base}${path}`)).text(), path).not.toContain(KEY);
    }
    const config = (await (await fetch(`${withKey.base}/api/v1/config`)).json()) as { data: { map: { enabled: boolean; style_id: string; key: string } } };
    expect(config.data.map).toEqual({ enabled: true, style_id: 'streets-v4', key: KEY }); // a browser key: restricted to the site address in MapTiler, by design
  });
  it('the list is always the complete alternative to the map', async () => {
    const html = await (await fetch(`${withKey.base}/`)).text();
    expect(html).toContain('id="results"');
    expect(html).toContain('Skip the map and go to the list');
    expect(html.match(/<li class="place"/g)?.length).toBe(9); // the fixture places that are public (the hostile-markup place is added only for browser tests)
  });
});

describe('without a key (local)', () => {
  it('uses the labelled placeholder: no provider is named in the policy and nothing is requested', async () => {
    const html = await (await fetch(`${without.base}/`)).text();
    expect(html).toContain('data-mode="mock"');
    expect(html).not.toContain(KEY);
    expect(await csp(without, '/')).not.toContain('maptiler');
  });
});
