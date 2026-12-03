// The demonstration, end to end, on the REAL stack (public Worker + team-area Worker over one database): the real places and the
// simulated evidence arrive through the real schema and aggregation; an invited person's experience, suggestion and correction go
// through the real forms' endpoints; a moderator approves it and it appears on the public page; and the guarded reset puts the
// demonstration back exactly as it started.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_GUARD_SQL, demoResetBlockers, demoResetSql, demoSeedSql } from '../../scripts/lib/demo-seed.ts';
import { PILOT_PLACES, pilotId } from '../../scripts/lib/pilot-places.ts';
import { STAFF, buildAssets, startStack } from './server.ts';
import type { Stack } from './server.ts';

const TODAY = new Date().toISOString().slice(0, 10);
const CITY = { CITY_NAME: 'Newcastle upon Tyne & Gateshead', CITY_COUNTRY: 'United Kingdom', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-1.69,54.935,-1.55,55.015]', DEMO_MODE: 'true', PARTNER_NAME: '' };
const baltic = pilotId(PILOT_PLACES.findIndex((p) => p.key === 'baltic'));
let s: Stack;
type Json = Record<string, any>;

beforeAll(async () => {
  buildAssets();
  s = await startStack({ seedSql: demoSeedSql(TODAY), pubVars: CITY, adminVars: CITY });
}, 300_000);
afterAll(async () => {
  await s?.stop();
});

const rows = (sql: string) => s.query(sql);
const count = (sql: string) => Number(rows(sql)[0]?.['n']);
const list = async (): Promise<Json[]> => {
  // The database file was just rewritten by the reset, which can make the local Worker restart for a moment: ask again.
  let last: unknown;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return ((await (await fetch(`${s.pub.base}/api/v1/locations`)).json()) as { data: { locations: Json[] } }).data.locations;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw last;
};
async function admin(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: Json }> {
  const headers: Record<string, string> = { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) };
  if (init.method && init.method !== 'GET') Object.assign(headers, { origin: s.admin.base, 'content-type': 'application/json' });
  const res = await fetch(`${s.admin.base}${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  return { status: res.status, json: ((await res.json().catch(() => ({}))) as Json) };
}
let n = 0;
const visitor = (): Record<string, string> => ({ 'content-type': 'application/json', origin: s.pub.base, 'cf-connecting-ip': `203.0.113.${(n += 1)}` });
const post = (path: string, body: unknown) => fetch(`${s.pub.base}${path}`, { method: 'POST', headers: visitor(), body: JSON.stringify(body) });

describe('the demonstration as a visitor sees it', () => {
  it('says what it is on every page, is not indexable, and shows the fifteen real places', async () => {
    const home = await (await fetch(`${s.pub.base}/`)).text();
    expect(home).toContain('<strong>Demonstration version</strong> — real locations, simulated ratings and visitor experiences.');
    expect(home).toContain('noindex');
    expect((home.match(/<li class="place"/g) ?? []).length).toBe(15);
    expect(home).toContain('simulated');
    const profile = await (await fetch(`${s.pub.base}/locations/${baltic}`)).text();
    expect(profile).toContain('<strong>Demonstration version</strong>');
    expect(profile).toMatch(/Based on \d+ simulated (assessments|visitor reports)/);
    expect(profile).toContain('Information from the venue, checked');
    // Wherever evidence is shown (summary, time of day, each rating's source, the visits and the reports) it says simulated.
    expect(profile).toContain('Simulated assessments');
    expect(profile).toContain('Simulated visitor reports');
    expect(profile).toContain('By time of day (simulated)');
    expect(profile).toContain('nobody carried them out');
    expect(profile).not.toMatch(/by a trained assessor\. Two visits/);
    expect(profile).not.toMatch(/>Visitor reports: \d+ ratings?/);
    expect(profile).not.toMatch(/officially verified|Officially verified/);
    expect(profile).not.toContain('Official and visitor information');
    const team = await (await fetch(`${s.admin.base}/`, { headers: { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) } })).text();
    expect(team).toContain('<strong>Demonstration version</strong>');
    expect(team).toContain('This is the team area.');
  });
  it('is computed by the real aggregation: two structured assessments and a realistic spread of reports per place, never marked official', async () => {
    const places = await list();
    expect(places).toHaveLength(15);
    let reports = 0;
    for (const p of places) {
      expect(p.official.n, p.name).toBe(2);
      expect(p.community.n, p.name).toBeGreaterThanOrEqual(3);
      expect(p.verification, p.name).toBe('community');
      reports += Number(p.community.n);
    }
    expect(reports).toBeGreaterThanOrEqual(145);
    expect(reports).toBeLessThanOrEqual(155);
    expect(new Set(places.map((p) => p.community.n)).size).toBeGreaterThanOrEqual(8);
  });
  it('waits for a moderator with about ten contributions, three suggestions and three correction requests', () => {
    expect(count("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending'")).toBe(10);
    expect(count("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'")).toBe(3);
    expect(count("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'")).toBe(3);
    expect(count("SELECT COUNT(*) AS n FROM observations WHERE source = 'official' AND status = 'approved'")).toBe(30);
  });
});

let observationId = '';
describe('an invited person shares, a moderator approves, and it appears', () => {
  let before = 0;
  it('accepts an experience through the real endpoint as pending, and it does not show yet', async () => {
    before = Number((await list()).find((p) => p.id === baltic)?.community.n);
    const requestId = crypto.randomUUID();
    const res = await post(`/api/v1/locations/${baltic}/contributions`, { request_id: requestId, visit_date: TODAY, time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: 1, exit_refuge: null }, notes: {}, facilities: {}, general_note: 'Simulated private note.', turnstile_token: 'test-pass' });
    expect(res.status, await res.clone().text()).toBe(202);
    observationId = String(rows(`SELECT id FROM observations WHERE request_id = '${requestId}'`)[0]?.['id']);
    expect(rows(`SELECT status FROM observations WHERE id = '${observationId}'`)[0]).toMatchObject({ status: 'pending' });
    expect(Number((await list()).find((p) => p.id === baltic)?.community.n)).toBe(before);
    expect(count("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending'")).toBe(11);
  });
  it('shows in the review queue, and approving it puts it on the public page straight away, with an audit entry', async () => {
    const d = await admin(`/api/v1/queue/observation/${observationId}`);
    expect(d.status).toBe(200);
    const approved = await admin(`/api/v1/queue/observation/${observationId}/decision`, { method: 'POST', body: { expected_version: d.json['data'].observation.version, decision: 'approve', reason_code: 'valid_observation' } });
    expect(approved.status).toBe(200);
    expect(Number((await list()).find((p) => p.id === baltic)?.community.n)).toBe(before + 1);
    expect(count(`SELECT COUNT(*) AS n FROM moderation_log WHERE entity_id = '${observationId}' AND action LIKE '%approve%'`)).toBeGreaterThanOrEqual(1);
  });
  it('takes a suggestion and a correction request through the real forms and queues them for a person', async () => {
    const s1 = await post('/api/v1/suggestions', { request_id: crypto.randomUUID(), name: 'Demonstration suggestion', address: '1 Example Street, Gateshead', category: 'park_garden', note: 'Simulated.', turnstile_token: 'test-pass' });
    expect(s1.status).toBe(202);
    const c1 = await post(`/api/v1/locations/${baltic}/corrections`, { request_id: crypto.randomUUID(), field: 'closure', note: 'Simulated correction.', turnstile_token: 'test-pass' });
    expect(c1.status).toBe(202);
    expect(count("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'")).toBe(4);
    expect(count("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'")).toBe(4);
  });
});

describe('the reset puts the demonstration back exactly as it started', () => {
  it('is allowed here (a demonstration database) and refused when a place was made by hand', async () => {
    expect(demoResetBlockers(rows(DEMO_GUARD_SQL)[0])).toEqual([]);
    const made = await admin('/api/v1/locations', { method: 'POST', body: { name: 'Hand-made place', address: '1 Test Road, Gateshead', category: 'library', coordinates: { longitude: -1.6, latitude: 54.95 } } });
    expect(made.status).toBe(201);
    expect(demoResetBlockers(rows(DEMO_GUARD_SQL)[0])).toHaveLength(1);
    rows(`DELETE FROM facilities WHERE location_id = '${String(made.json['data'].id)}'`);
    const gone = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', resolve(import.meta.dirname, '../../apps/public/wrangler.jsonc'), '--persist-to', s.persist, '--command', `DELETE FROM moderation_log WHERE entity_id = '${String(made.json['data'].id)}'; DELETE FROM locations WHERE id = '${String(made.json['data'].id)}';`], { encoding: 'utf8', env: { ...process.env, CI: '1' } });
    expect(gone.status, gone.stderr).toBe(0);
    expect(demoResetBlockers(rows(DEMO_GUARD_SQL)[0])).toEqual([]);
  });
  it('removes what the demonstration gathered and lays the simulated evidence down again, leaving the real places untouched', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'demo-reset-'));
    const file = join(dir, 'reset.sql');
    writeFileSync(file, demoResetSql(TODAY));
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', resolve(import.meta.dirname, '../../apps/public/wrangler.jsonc'), '--persist-to', s.persist, '--file', file], { encoding: 'utf8', env: { ...process.env, CI: '1' } });
    rmSync(dir, { recursive: true, force: true });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM locations')).toBe(15);
    expect(count("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending'")).toBe(10);
    expect(count("SELECT COUNT(*) AS n FROM suggestions")).toBe(3);
    expect(count("SELECT COUNT(*) AS n FROM corrections")).toBe(3);
    expect(count("SELECT COUNT(*) AS n FROM observations WHERE source = 'official'")).toBe(30);
    expect(count(`SELECT COUNT(*) AS n FROM observations WHERE id = '${observationId}'`)).toBe(0); // the approved experience is gone
    expect(count("SELECT COUNT(*) AS n FROM moderation_log WHERE action = 'demo_reset'")).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM moderation_log")).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM locations WHERE verification <> 'community'")).toBe(0);
    const places = await list();
    let reports = 0;
    for (const p of places) reports += Number(p.community.n);
    expect(reports).toBeGreaterThanOrEqual(145);
    expect(reports).toBeLessThanOrEqual(155);
  });
});
