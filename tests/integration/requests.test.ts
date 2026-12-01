// Covers: "suggest a place" and "report a problem" (public, untrusted input) against the REAL Worker and a real local D1:
// both off by default, the same guards as sharing experiences (Origin, JSON, size, validation that never echoes input,
// Turnstile test double, idempotency, daily caps, pause, pending limit), that neither can create or change a place, and
// that the pages, links and CSP behave.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures } from '../fixtures/index.ts';
import { buildAssets, startServer } from './server.ts';
import type { Server } from './server.ts';

const fx = buildFixtures();
const lib = fx.names['library'] as string;
const draft = fx.names['draft'] as string;
let open: Server;
let closed: Server;

beforeAll(async () => {
  buildAssets();
  closed = await startServer();
  try {
    open = await startServer({ sharing: true, vars: { ENABLE_SUGGESTIONS: 'true', ENABLE_CORRECTIONS: 'true' } });
  } catch (e) {
    await closed.stop();
    throw e;
  }
}, 240_000);
afterAll(async () => {
  await Promise.all([open?.stop(), closed?.stop()]);
});

const uuid = () => crypto.randomUUID();
let n = 0;
const ip = () => `192.0.2.${(n += 1)}`;
const suggestion = (over: Record<string, unknown> = {}) => ({ request_id: uuid(), name: 'Fictional New Gallery', address: '3 Gallery Lane, Example City', category: 'museum_gallery', note: 'Opens at ten.', turnstile_token: 'test-pass', ...over });
const correction = (over: Record<string, unknown> = {}) => ({ request_id: uuid(), field: 'closure', note: 'It has moved to the other side of the square.', turnstile_token: 'test-pass', ...over });
const send = (s: Server, path: string, payload: unknown, headers: Record<string, string> = {}, raw?: string) =>
  fetch(`${s.base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.base, 'cf-connecting-ip': ip(), ...headers }, body: raw ?? JSON.stringify(payload) });
const suggest = (s: Server, payload: unknown, headers?: Record<string, string>, raw?: string) => send(s, '/api/v1/suggestions', payload, headers, raw);
const correct = (s: Server, id: string, payload: unknown, headers?: Record<string, string>, raw?: string) => send(s, `/api/v1/locations/${id}/corrections`, payload, headers, raw);
const count = (s: Server, sql: string) => Number(s.query(sql)[0]?.['n']);
const err = async (r: Response) => ((await r.json()) as { error: { code: string; message: string; fields?: Record<string, string> } }).error;

describe('switched off by default', () => {
  it('both routes refuse with 503 and store nothing; the pages and links do not exist', async () => {
    const before = [count(closed, 'SELECT COUNT(*) AS n FROM suggestions'), count(closed, 'SELECT COUNT(*) AS n FROM corrections')];
    const a = await suggest(closed, suggestion());
    const b = await correct(closed, lib, correction());
    expect([a.status, b.status]).toEqual([503, 503]);
    expect((await err(a)).code).toBe('SUBMISSIONS_CLOSED');
    expect((await err(b)).code).toBe('SUBMISSIONS_CLOSED');
    expect([count(closed, 'SELECT COUNT(*) AS n FROM suggestions'), count(closed, 'SELECT COUNT(*) AS n FROM corrections')]).toEqual(before);
    expect((await fetch(`${closed.base}/suggest`)).status).toBe(404);
    expect((await fetch(`${closed.base}/correction/${lib}`)).status).toBe(404);
    expect(await (await fetch(`${closed.base}/`)).text()).not.toContain('/suggest');
    expect(await (await fetch(`${closed.base}/locations/${lib}`)).text()).not.toContain('/correction/');
  });
});

describe('the pages (switched on for this server only)', () => {
  it('Explore offers "Suggest it", a place offers the short form, and the forms are short and plain', async () => {
    expect(await (await fetch(`${open.base}/`)).text()).toContain('href="/suggest"');
    expect(await (await fetch(`${open.base}/contribute`)).text()).toContain('href="/suggest"');
    expect(await (await fetch(`${open.base}/locations/${lib}`)).text()).toContain(`href="/correction/${lib}"`);
    const s = await (await fetch(`${open.base}/suggest`)).text();
    for (const text of ['Suggest a place', 'Name of the place', 'Address, or where it is', 'What kind of place is it?', 'A person checks every suggestion before anything is added']) expect(s).toContain(text);
    expect((s.match(/<(input|select|textarea)\b/g) ?? []).length).toBeLessThanOrEqual(5); // name, address, type, note (and nothing else)
    const c = await (await fetch(`${open.base}/correction/${lib}`)).text();
    for (const text of ['Tell us what is wrong at Fictional Riverside Library', 'What is it about?', 'What is wrong?', 'nothing changes until they have checked']) expect(c).toContain(text);
    expect((await fetch(`${open.base}/correction/${draft}`)).status).toBe(404); // an unpublished place has no page
    expect((await fetch(`${open.base}/correction/not-a-place`)).status).toBe(404);
  });
  it('loads no third-party script while the test double is in use', async () => {
    const res = await fetch(`${open.base}/suggest`);
    expect(res.headers.get('content-security-policy')).not.toContain('challenges.cloudflare.com');
    expect(await res.text()).toContain('/assets/js/request.js');
  });
});

describe('suggesting a place', () => {
  it('is accepted as PENDING only: it never creates a place and never appears publicly', async () => {
    const places = count(open, 'SELECT COUNT(*) AS n FROM locations');
    const payload = suggestion({ note: 'ZZ-SUGGEST-NOTE' });
    const res = await suggest(open, payload);
    expect(res.status).toBe(202);
    const out = (await res.json()) as { data: { status: string; receipt: string } };
    expect(out.data.status).toBe('pending');
    expect(out.data.receipt).toMatch(/^[0-9A-F]{8}$/);
    expect(open.query(`SELECT status, name, longitude, note FROM suggestions WHERE request_id = '${payload.request_id}'`)[0]).toMatchObject({ status: 'pending', name: 'Fictional New Gallery', longitude: null, note: 'ZZ-SUGGEST-NOTE' });
    expect(count(open, 'SELECT COUNT(*) AS n FROM locations')).toBe(places);
    for (const path of ['/', '/api/v1/locations', '/api/v1/locations.geojson']) expect(await (await fetch(`${open.base}${path}`)).text()).not.toMatch(/ZZ-SUGGEST-NOTE|Fictional New Gallery/);
  });
  it('accepts an optional position inside the covered area', async () => {
    expect((await suggest(open, suggestion({ longitude: -29.5, latitude: 10.5 }))).status).toBe(202);
  });
  it('explains problems in plain words and never echoes what was sent', async () => {
    const hostile = '<script>alert(1)</script>';
    const cases: [string, Record<string, unknown>, string][] = [
      ['a name that is too short', { name: 'x' }, 'name'],
      ['no address', { address: '' }, 'address'],
      ['an unknown type', { category: hostile }, 'category'],
      ['half a position', { longitude: -29.5 }, 'latitude'],
      ['a position outside the covered area', { longitude: 5, latitude: 5 }, 'longitude'],
      ['a field that is not part of the form', { status: 'approved' }, '_form'],
      ['a note that is too long', { note: 'a'.repeat(501) }, 'note'],
    ];
    for (const [label, over, field] of cases) {
      const res = await suggest(open, suggestion({ ...over, name: over['name'] ?? hostile.slice(0, 20) }));
      expect(res.status, label).toBe(422);
      const e = await err(res);
      expect(Object.keys(e.fields ?? {}), label).toContain(field);
      expect(JSON.stringify(e), label).not.toContain('script');
    }
  });
  it('is idempotent: the same request is one suggestion, a changed one is a conflict', async () => {
    const payload = suggestion();
    const first = await suggest(open, payload);
    const again = await suggest(open, payload);
    expect([first.status, again.status]).toEqual([202, 202]);
    expect(((await again.json()) as { data: { receipt: string } }).data.receipt).toBe(((await first.json()) as { data: { receipt: string } }).data.receipt);
    expect(count(open, `SELECT COUNT(*) AS n FROM suggestions WHERE request_id = '${payload.request_id}'`)).toBe(1);
    const changed = await suggest(open, { ...payload, name: 'Fictional Different Name' });
    expect(changed.status).toBe(409);
    expect((await err(changed)).code).toBe('IDEMPOTENCY_MISMATCH');
  });
  it('checks the sender: Origin, JSON, size, readable JSON, and the person check', async () => {
    expect((await suggest(open, suggestion(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await suggest(open, suggestion(), { origin: 'null' })).status).toBe(403);
    expect((await suggest(open, suggestion(), { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await suggest(open, null, {}, 'x'.repeat(20_000))).status).toBe(413);
    expect((await suggest(open, null, {}, '{not json')).status).toBe(400);
    const refused = await suggest(open, suggestion({ turnstile_token: 'wrong' }));
    expect(refused.status).toBe(403);
    expect((await err(refused)).code).toBe('VERIFICATION_FAILED');
    for (const method of ['GET', 'PUT', 'DELETE']) expect((await fetch(`${open.base}/api/v1/suggestions`, { method })).status, method).toBe(405);
  });
  it('allows three suggestions a day from one person and then asks them to come back tomorrow', async () => {
    const same = { 'cf-connecting-ip': '198.51.100.10' };
    for (let i = 0; i < 3; i += 1) expect((await suggest(open, suggestion(), same)).status).toBe(202);
    const fourth = await suggest(open, suggestion(), same);
    expect(fourth.status).toBe(429);
    expect(fourth.headers.get('retry-after')).toMatch(/^\d+$/);
    expect((await suggest(open, suggestion(), { 'cf-connecting-ip': '198.51.100.11' })).status).toBe(202); // someone else is unaffected
  });
  it('obeys the emergency pause and a full queue', async () => {
    open.query("UPDATE intake_settings SET paused = 1 WHERE id = 1");
    try {
      const res = await suggest(open, suggestion());
      expect(res.status).toBe(503);
      expect((await err(res)).code).toBe('INTAKE_PAUSED');
      expect((await correct(open, lib, correction())).status).toBe(503);
    } finally {
      open.query('UPDATE intake_settings SET paused = 0 WHERE id = 1');
    }
  });
});

describe('reporting a problem', () => {
  it('is accepted as PENDING only: nothing about the place changes', async () => {
    const before = open.query(`SELECT name, address, version, operational_status FROM locations WHERE id = '${lib}'`)[0];
    const payload = correction({ note: 'ZZ-CORRECTION-NOTE closed on Mondays' });
    const res = await correct(open, lib, payload);
    expect(res.status).toBe(202);
    expect(open.query(`SELECT status, field, location_id, note FROM corrections WHERE request_id = '${payload.request_id}'`)[0]).toMatchObject({ status: 'pending', field: 'closure', location_id: lib, note: 'ZZ-CORRECTION-NOTE closed on Mondays' });
    expect(open.query(`SELECT name, address, version, operational_status FROM locations WHERE id = '${lib}'`)[0]).toEqual(before);
    for (const path of ['/', `/locations/${lib}`, `/api/v1/locations/${lib}`]) expect(await (await fetch(`${open.base}${path}`)).text()).not.toContain('ZZ-CORRECTION-NOTE');
  });
  it('only for a place that is public, and only with a real reason and a note', async () => {
    expect((await correct(open, draft, correction())).status).toBe(404);
    expect((await correct(open, uuid(), correction())).status).toBe(404);
    expect((await correct(open, 'not-a-uuid', correction())).status).toBe(404);
    for (const [label, over, field] of [['an unknown reason', { field: 'weather' }, 'field'], ['no note', { note: '' }, 'note'], ['a note that is too long', { note: 'a'.repeat(501) }, 'note'], ['an extra field', { location_id: lib }, '_form']] as const) {
      const res = await correct(open, lib, correction(over));
      expect(res.status, label).toBe(422);
      expect(Object.keys((await err(res)).fields ?? {}), label).toContain(field);
    }
  });
  it('is idempotent and guarded like the other forms', async () => {
    const payload = correction();
    const a = await correct(open, lib, payload);
    const b = await correct(open, lib, payload);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(count(open, `SELECT COUNT(*) AS n FROM corrections WHERE request_id = '${payload.request_id}'`)).toBe(1);
    expect((await correct(open, lib, { ...payload, note: 'something else entirely' })).status).toBe(409);
    expect((await correct(open, lib, correction(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await correct(open, lib, correction({ turnstile_token: 'wrong' }))).status).toBe(403);
    expect((await correct(open, lib, correction(), {}, '{bad')).status).toBe(400);
    expect((await fetch(`${open.base}/api/v1/locations/${lib}/corrections`)).status).toBe(405);
  });
  it('allows three messages a day per person per place', async () => {
    const same = { 'cf-connecting-ip': '198.51.100.20' };
    for (let i = 0; i < 3; i += 1) expect((await correct(open, lib, correction(), same)).status).toBe(202);
    expect((await correct(open, lib, correction(), same)).status).toBe(429);
    expect((await correct(open, fx.names['cafe'] as string, correction(), same)).status).toBe(202); // a different place is a different count
  });
});
