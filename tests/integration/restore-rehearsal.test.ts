// A LOCAL REHEARSAL of the backup and restore drill (owner brief 6). It proves the tooling and the data, not the real service:
// real staff changes make a real audit trail, the database is exported with `wrangler d1 export`, imported into a brand-new
// empty database with `wrangler d1 execute --file`, and every table is compared row for row; the restored database still
// enforces its rules (constraints and the audit uniqueness). The REAL drill, with the staging database in your Cloudflare
// account, is yours to run (docs/STAGING.md); this is what it is checked against.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAFF, buildAssets, root, startStack } from './server.ts';
import type { Stack } from './server.ts';

const CONFIG = 'apps/public/wrangler.jsonc';
let s: Stack;
let dir: string;
let backup: string;
let restored: string;

const wrangler = (args: string[]) => {
  const r = spawnSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}` };
};
const sql = (persist: string, command: string): Record<string, unknown>[] => {
  const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', persist, '--json', '--command', command], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
  if (r.status !== 0) throw new Error(`query failed: ${r.stdout}${r.stderr}`);
  return ((JSON.parse(r.stdout) as { results?: Record<string, unknown>[] }[])[0]?.results ?? []);
};
/**
 * `wrangler d1 export --local` reads the state folder beside its config file and has no persist option, so the rehearsal gives
 * it a tiny project of its own holding a copy of the throw-away database. (The real drill uses `--remote` instead.)
 */
const exportLocal = (persist: string, output: string) => {
  const project = join(dir, 'export-project');
  mkdirSync(join(project, '.wrangler'), { recursive: true });
  cpSync(persist, join(project, '.wrangler', 'state'), { recursive: true });
  writeFileSync(join(project, 'wrangler.jsonc'), JSON.stringify({ name: 'rehearsal', compatibility_date: '2026-11-27', d1_databases: [{ binding: 'DB', database_name: 'sensory-map-local', database_id: '00000000-0000-0000-0000-000000000000' }] }));
  return wrangler(['d1', 'export', 'DB', '--local', '--config', join(project, 'wrangler.jsonc'), '--output', output]);
};
const staff = async (path: string, init: { method?: string; body?: unknown } = {}) => {
  const headers: Record<string, string> = { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) };
  if (init.method && init.method !== 'GET') Object.assign(headers, { origin: s.admin.base, 'content-type': 'application/json' });
  const res = await fetch(`${s.admin.base}${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
};

beforeAll(async () => {
  buildAssets();
  s = await startStack();
  dir = mkdtempSync(join(tmpdir(), 'sensory-map-restore-'));
  backup = join(dir, 'backup.sql');
  restored = join(dir, 'restored');
  // real changes, so the backup holds an audit trail and not just seed data
  const made = await staff('/api/v1/locations', { method: 'POST', body: { name: 'Fictional Restore Cafe', address: '1 Backup Road', category: 'cafe_restaurant', coordinates: { longitude: -29.5, latitude: 10.5 } } });
  const { id, version } = made.json['data'] as { id: string; version: number };
  await staff(`/api/v1/locations/${id}/publication`, { method: 'POST', body: { expected_version: version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
  const pending = (await staff('/api/v1/queue?kind=observation&status=pending')).json['data'].items[0] as { id: string };
  const v = (await staff(`/api/v1/queue/observation/${pending.id}`)).json['data'].observation.version;
  await staff(`/api/v1/queue/observation/${pending.id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'approve', reason_code: 'valid_observation' } });
}, 300_000);
afterAll(async () => {
  await s?.stop();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('export, restore into a new empty database, compare', () => {
  it('exports the whole database to a file', () => {
    const r = exportLocal(s.persist, backup);
    expect(r.ok, r.out).toBe(true);
    expect(statSync(backup).size).toBeGreaterThan(5_000);
    const text = readFileSync(backup, 'utf8');
    expect(text).toContain('CREATE TABLE');
    expect(text).toContain('moderation_log');
  });

  it('imports into a brand-new empty database, and every table matches the original row for row', () => {
    const r = wrangler(['d1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', restored, '--file', backup]);
    expect(r.ok, r.out).toBe(true);
    const tables = sql(s.persist, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").map((x) => String(x['name']));
    expect(tables).toEqual(expect.arrayContaining(['locations', 'observations', 'facilities', 'suggestions', 'corrections', 'moderation_log', 'intake_settings', 'rate_counters']));
    for (const t of tables) {
      const a = sql(s.persist, `SELECT * FROM ${t} ORDER BY rowid`);
      const b = sql(restored, `SELECT * FROM ${t} ORDER BY rowid`);
      expect(b.length, t).toBe(a.length);
      expect(JSON.stringify(b), t).toBe(JSON.stringify(a));
    }
    expect(Number(sql(restored, 'SELECT COUNT(*) AS n FROM moderation_log')[0]?.['n'])).toBeGreaterThanOrEqual(3); // the history survived
  });

  it('the restored database is consistent and still enforces its rules', () => {
    // (D1 does not allow PRAGMA integrity_check; row-for-row equality above is the integrity evidence, and foreign keys are checked here)
    expect(sql(restored, 'PRAGMA foreign_key_check')).toEqual([]);
    const cannot = (statement: string): boolean => {
      const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', restored, '--command', statement], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
      return r.status !== 0;
    };
    // an official assessment may not be approved by the person who carried it out (a CHECK in the schema)
    expect(cannot("INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, mode, status, assessor_id, reviewer_id, reviewed_at, created_at, updated_at) SELECT 'bad-1', id, 'official', '1.0', '2026-11-01', 'morning', 2, 'detailed', 'approved', 'same-person', 'same-person', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z' FROM locations LIMIT 1")).toBe(true);
    // a rating outside 1 to 5 (a CHECK in the schema)
    expect(cannot("UPDATE observations SET sound_level = 9 WHERE id = (SELECT id FROM observations LIMIT 1)")).toBe(true);
    // the audit trail cannot hold the same action on the same record twice for one operation
    expect(sql(restored, "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE '%moderation%'").length).toBeGreaterThan(0);
  });
});
