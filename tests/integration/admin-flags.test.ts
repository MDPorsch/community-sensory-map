// Covers: A09 (the flags cannot be bypassed from the staff side) and the staff screens' honesty about them. With the
// community-places flag OFF (the committed default), a draft place cannot be published without an official assessment,
// however the request is made; with sharing flags off the staff interface says so instead of offering to pause nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAFF, buildAssets, startStack } from './server.ts';
import type { Stack } from './server.ts';

let s: Stack;
beforeAll(async () => {
  buildAssets();
  s = await startStack({ flags: { contributions: false, suggestions: false, corrections: false, communityLocations: false } });
}, 240_000);
afterAll(async () => {
  await s?.stop();
});

const call = async (path: string, init: { method?: string; body?: unknown } = {}) => {
  const headers: Record<string, string> = { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) };
  if (init.method && init.method !== 'GET') Object.assign(headers, { origin: s.admin.base, 'content-type': 'application/json' });
  return fetch(`${s.admin.base}${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
};

describe('with the community-places flag off', () => {
  it('a draft place cannot be published by any request, and nothing changes', async () => {
    const made = await call('/api/v1/locations', { method: 'POST', body: { name: 'Fictional Flag Cafe', address: '1 Flag Road', category: 'cafe_restaurant', coordinates: { longitude: -29.5, latitude: 10.5 } } });
    const { id, version } = ((await made.json()) as { data: { id: string; version: number } }).data;
    const res = await call(`/api/v1/locations/${id}/publication`, { method: 'POST', body: { expected_version: version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('FLAG_OFF');
    expect(s.query(`SELECT status, version FROM locations WHERE id = '${id}'`)[0]).toMatchObject({ status: 'draft', version });
    expect(s.query(`SELECT COUNT(*) AS n FROM moderation_log WHERE entity_id = '${id}' AND action = 'publish_community'`)[0]?.['n']).toBe(0);
    const names = ((await (await fetch(`${s.pub.base}/api/v1/locations`)).json()) as { data: { locations: { name: string }[] } }).data.locations.map((l) => l.name);
    expect(names).not.toContain('Fictional Flag Cafe');
  });
  it('the staff screens say plainly that sharing is switched off and do not offer a pause that would do nothing', async () => {
    const data = await (await call('/data')).text();
    expect(data).toContain('Switched off in this version of the service');
    expect(data).toContain('Publishing places without an official assessment: off');
    expect(data).not.toContain('Pause sharing now');
    const home = await (await call('/')).text();
    expect(home).toContain('Switched off in this version of the service.');
  });
  it('the publish form is replaced by an explanation, and official verification is still the way in', async () => {
    const list = (await (await call('/api/v1/locations?status=draft')).json()) as { data: { locations: { id: string; name: string }[] } };
    const place = list.data.locations.find((l) => l.name === 'Fictional Flag Cafe');
    const html = await (await call(`/places/${place?.id}`)).text();
    expect(html).toContain('Publishing places that have not been officially assessed is switched off in this version of the service.');
    expect(html).not.toContain('Publish this place');
    expect(html).toContain('Officially verified');
  });
});
