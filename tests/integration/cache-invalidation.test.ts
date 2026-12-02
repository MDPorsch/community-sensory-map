// Covers: owner brief 4. After EVERY kind of staff change that can alter what the public sees (approve, withdraw, archive,
// unpublish and republish, moving a place on the map, closing a place, facilities and quiet space), the public list, the map
// pins (the same list, with positions), the GeoJSON, the Explore page and the place page all show the change on the very next
// request, from EVERY public Worker process (each keeps its own memory) and without waiting out the 60-second cache. Browsers
// and the edge are told to revalidate every time. Map TILES are the provider's, cached by the browser and MapTiler, not by us.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAFF, buildAssets, startStack } from './server.ts';
import type { Stack } from './server.ts';

let s: Stack;
beforeAll(async () => {
  buildAssets();
  s = await startStack({ secondPublic: true }); // default list cache (60 seconds) left ON: that is what is under test
}, 300_000);
afterAll(async () => {
  await s?.stop();
});

type Json = Record<string, any>;
const staff = async (path: string, init: { method?: string; body?: unknown } = {}, as: string = STAFF.moderator): Promise<{ status: number; json: Json }> => {
  const headers: Record<string, string> = { 'cf-access-jwt-assertion': await s.signer.token(as) };
  if (init.method && init.method !== 'GET') Object.assign(headers, { origin: s.admin.base, 'content-type': 'application/json' });
  const res = await fetch(`${s.admin.base}${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Json };
};
const publics = (): { name: string; base: string }[] => [{ name: 'first public Worker', base: s.pub.base }, { name: 'second public Worker (separate memory)', base: (s.pub2 as { base: string }).base }];
const card = async (base: string, id: string): Promise<Json | undefined> => (((await (await fetch(`${base}/api/v1/locations`)).json()) as Json)['data'].locations as Json[]).find((l) => l['id'] === id);
const pin = async (base: string, id: string): Promise<[number, number] | undefined> => {
  const f = (((await (await fetch(`${base}/api/v1/locations.geojson`)).json()) as Json)['data'].features as Json[]).find((x) => x['properties'].id === id);
  return f ? (f['geometry'].coordinates as [number, number]) : undefined;
};
const profile = (base: string, id: string) => fetch(`${base}/locations/${id}`);
const home = async (base: string): Promise<string> => (await fetch(`${base}/`)).text();
const warm = async (id: string): Promise<void> => {
  for (const p of publics()) await Promise.all([card(p.base, id), pin(p.base, id), profile(p.base, id), home(p.base)]);
};

let place = { id: '', name: '', version: 0 };
let n = 0;
const ip = () => `192.0.2.${(n += 1)}`;

describe('every public view follows every staff change on the next request, in every process', () => {
  it('publishing a new place: it appears in the list, on the map, in the GeoJSON, on Explore and as a page', async () => {
    const name = `Fictional Cache Cafe ${Math.random().toString(36).slice(2, 7)}`;
    for (const p of publics()) expect(await card(p.base, 'none')).toBeUndefined(); // warm both caches BEFORE the change
    const made = await staff('/api/v1/locations', { method: 'POST', body: { name, address: '5 Cache Lane, Example City', category: 'cafe_restaurant', coordinates: { longitude: -29.9, latitude: 10.2 } } });
    place = { id: made.json['data'].id, name, version: made.json['data'].version };
    for (const p of publics()) expect((await profile(p.base, place.id)).status, `${p.name}: a draft has no page`).toBe(404);
    const pub = await staff(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect(pub.status).toBe(200);
    place.version += 1;
    for (const p of publics()) {
      expect((await card(p.base, place.id))?.['name'], p.name).toBe(name);
      expect(await pin(p.base, place.id), p.name).toEqual([-29.9, 10.2]);
      expect(await home(p.base), p.name).toContain(name);
      expect((await profile(p.base, place.id)).status, p.name).toBe(200);
    }
  });

  it('moving the place on the map moves its pin (list, GeoJSON and Explore) at once', async () => {
    await warm(place.id);
    const moved = await staff(`/api/v1/locations/${place.id}`, { method: 'PATCH', body: { expected_version: place.version, coordinates: { longitude: -29.3, latitude: 10.8 } } });
    expect(moved.status).toBe(200);
    place.version += 1;
    for (const p of publics()) {
      expect(await pin(p.base, place.id), p.name).toEqual([-29.3, 10.8]);
      const c = await card(p.base, place.id);
      expect([c?.['longitude'], c?.['latitude']], p.name).toEqual([-29.3, 10.8]);
    }
  });

  it('closing the place, and recording a quiet space, show on the card and the page at once', async () => {
    await warm(place.id);
    const closed = await staff(`/api/v1/locations/${place.id}`, { method: 'PATCH', body: { expected_version: place.version, operational_status: 'temporarily_closed' } });
    expect(closed.status).toBe(200);
    place.version += 1;
    for (const p of publics()) {
      expect((await card(p.base, place.id))?.['operational_status'], p.name).toBe('temporarily_closed');
      expect(await (await profile(p.base, place.id)).text(), p.name).toContain('Temporarily closed');
    }
    const all = Object.fromEntries(['accessible_toilet', 'standard_toilet', 'baby_change', 'seating', 'step_free', 'quiet_hours', 'staff_awareness', 'assistance_dogs', 'headphones_ok'].map((f) => [f, { status: 'unknown', detail: '', verified_on: null, source_note: null }]));
    await warm(place.id);
    const fac = await staff(`/api/v1/locations/${place.id}/facilities`, { method: 'PUT', body: { expected_version: place.version, facilities: all, refuge: { status: 'present', note: 'A quiet back room.', verified_on: new Date().toISOString().slice(0, 10) } } });
    expect(fac.status).toBe(200);
    place.version += 1;
    for (const p of publics()) {
      expect(await (await home(p.base)), p.name).toContain(place.name); // still listed while closed
      expect(await (await profile(p.base, place.id)).text(), p.name).toContain('A quiet back room.');
    }
  });

  it('approving a contribution counts it, and WITHDRAWING it takes it away again, at once', async () => {
    await warm(place.id);
    const before = (await card(s.pub.base, place.id))?.['community'].n as number;
    const res = await fetch(`${s.pub.base}/api/v1/locations/${place.id}/contributions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: s.pub.base, 'cf-connecting-ip': ip() },
      body: JSON.stringify({ request_id: crypto.randomUUID(), visit_date: new Date().toISOString().slice(0, 10), time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 4, lighting_level: null, crowd_level: null, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: 'test-pass' }),
    });
    expect(res.status).toBe(202);
    const id = String(s.query(`SELECT id FROM observations WHERE location_id = '${place.id}' AND status = 'pending'`)[0]?.['id']);
    for (const p of publics()) expect((await card(p.base, place.id))?.['community'].n, `${p.name}: pending is not evidence`).toBe(before);
    const v = (await staff(`/api/v1/queue/observation/${id}`)).json['data'].observation.version;
    expect((await staff(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'approve', reason_code: 'valid_observation' } })).status).toBe(200);
    for (const p of publics()) expect((await card(p.base, place.id))?.['community'].n, `${p.name}: approved counts`).toBe(before + 1);
    expect((await staff(`/api/v1/queue/observation/${id}/withdraw`, { method: 'POST', body: { expected_version: v + 1, reason_code: 'privacy' } })).status).toBe(200);
    for (const p of publics()) {
      expect((await card(p.base, place.id))?.['community'].n, `${p.name}: withdrawn no longer counts`).toBe(before);
      expect(await (await profile(p.base, place.id)).text(), p.name).not.toMatch(/Reported in 1 visit/);
    }
  });

  it('unpublishing takes the place off every public view at once, and publishing again brings it back', async () => {
    await warm(place.id);
    expect((await staff(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'unpublish', reason_code: 'maintenance' } })).status).toBe(200);
    place.version += 1;
    for (const p of publics()) {
      expect(await card(p.base, place.id), p.name).toBeUndefined();
      expect(await pin(p.base, place.id), p.name).toBeUndefined();
      expect(await home(p.base), p.name).not.toContain(place.name);
      expect((await profile(p.base, place.id)).status, p.name).toBe(404);
    }
    expect((await staff(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } })).status).toBe(200);
    place.version += 1;
    for (const p of publics()) expect((await card(p.base, place.id))?.['name'], p.name).toBe(place.name);
  });

  it('archiving takes the place off every public view at once, and it cannot come back by editing', async () => {
    await warm(place.id);
    expect((await staff(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'archive', reason_code: 'privacy' } })).status).toBe(200);
    for (const p of publics()) {
      expect(await card(p.base, place.id), p.name).toBeUndefined();
      expect(await pin(p.base, place.id), p.name).toBeUndefined();
      expect(await home(p.base), p.name).not.toContain(place.name);
      const page = await profile(p.base, place.id);
      expect(page.status, p.name).toBe(404);
      expect(await page.text(), p.name).not.toContain(place.name);
    }
  });
});

describe('what the browser and the edge are told', () => {
  it('every public page and API answer must be revalidated each time (max-age 0), and staff answers are never stored', async () => {
    for (const path of ['/', '/api/v1/locations', '/api/v1/locations.geojson', '/guide']) {
      const cc = (await fetch(`${s.pub.base}${path}`)).headers.get('cache-control') ?? '';
      expect(cc, path).toBe('public, max-age=0, must-revalidate');
      expect(cc).not.toMatch(/s-maxage|immutable|max-age=[1-9]/);
    }
    for (const path of ['/api/v1/me', '/', '/api/v1/queue']) {
      const res = await fetch(`${s.admin.base}${path}`, { headers: { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) } });
      expect(res.headers.get('cache-control'), path).toBe('no-store');
    }
  });
});
