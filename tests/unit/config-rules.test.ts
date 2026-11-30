// Proves the configuration verifier catches mixed environments, secrets in vars, enabled flags and placeholders.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCrossConfig, checkDeployReadiness, checkWranglerConfig, parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';

const load = (p: string) => parseJsonc(readFileSync(resolve(import.meta.dirname, '../..', p), 'utf8')) as Record<string, Json>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const pub = () => clone(load('apps/public/wrangler.jsonc'));
const admin = () => clone(load('apps/admin/wrangler.jsonc'));
const envBlock = (c: Record<string, Json>, e: string) => (c['env'] as Record<string, Record<string, Json>>)[e] as Record<string, Json>;
const varsOf = (b: Record<string, Json>) => b['vars'] as Record<string, Json>;

describe('committed configs', () => {
  it('pass every structural rule', () => {
    expect(checkWranglerConfig('public', pub())).toEqual([]);
    expect(checkWranglerConfig('admin', admin())).toEqual([]);
    expect(checkCrossConfig(pub(), admin())).toEqual([]);
  });
  it('parses JSONC with whole-line comments and URLs containing //', () => {
    const c = parseJsonc('// comment\n{ "a": "http://localhost:1" }') as Record<string, Json>;
    expect(c['a']).toBe('http://localhost:1');
  });
});

describe('structural rules', () => {
  it('rejects a worker name reused across blocks (a bare `wrangler deploy` must never hit production)', () => {
    const c = pub();
    c['name'] = 'sensory-map';
    expect(checkWranglerConfig('public', c).some((i) => /reused/.test(i.message))).toBe(true);
  });
  it('requires preview URLs off and workers.dev on in every block', () => {
    const c = pub();
    envBlock(c, 'production')['preview_urls'] = true;
    envBlock(c, 'staging')['workers_dev'] = false;
    const msgs = checkWranglerConfig('public', c).map((i) => i.message);
    expect(msgs.some((m) => /preview_urls/.test(m))).toBe(true);
    expect(msgs.some((m) => /workers_dev/.test(m))).toBe(true);
  });
  it('requires admin to be worker-first for every request', () => {
    const c = admin();
    (c['assets'] as Record<string, Json>)['run_worker_first'] = ['/api/*'];
    expect(checkWranglerConfig('admin', c).some((i) => /run_worker_first/.test(i.message))).toBe(true);
  });
  it('rejects secrets in vars and any enabled feature flag', () => {
    const c = pub();
    varsOf(envBlock(c, 'production'))['TURNSTILE_SECRET'] = 'x';
    varsOf(envBlock(c, 'production'))['ENABLE_CONTRIBUTIONS'] = 'true';
    varsOf(c)['ENABLE_SUGGESTIONS'] = true;
    const msgs = checkWranglerConfig('public', c).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/TURNSTILE_SECRET looks like a secret/);
    expect(msgs).toMatch(/ENABLE_CONTRIBUTIONS must be the string "false"/);
    expect(msgs).toMatch(/ENABLE_SUGGESTIONS must be the string "false"/);
  });
  it('requires each environment to bind its own database and the local block to avoid real ones', () => {
    const c = pub();
    (envBlock(c, 'production')['d1_databases'] as Record<string, Json>[])[0]!['database_name'] = 'sensory-map-staging';
    (c['d1_databases'] as Record<string, Json>[])[0]!['database_name'] = 'sensory-map-prod';
    const msgs = checkWranglerConfig('public', c).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/production must bind sensory-map-prod/);
    expect(msgs).toMatch(/local block must not reference/);
  });
  it('requires the APP_ENV value to match its block (no mixed environments)', () => {
    const c = pub();
    varsOf(envBlock(c, 'staging'))['APP_ENV'] = 'production';
    expect(checkWranglerConfig('public', c).some((i) => /APP_ENV/.test(i.message))).toBe(true);
  });
  it('requires non-inheritable bindings to be repeated per environment', () => {
    const c = pub();
    delete envBlock(c, 'staging')['d1_databases'];
    expect(checkWranglerConfig('public', c).some((i) => /exactly one D1 binding/.test(i.message))).toBe(true);
  });
  it('requires both Workers of an environment to agree on city, origins and database', () => {
    const p = pub();
    const a = admin();
    varsOf(envBlock(a, 'production'))['CITY_TIME_ZONE'] = 'Europe/Paris';
    (envBlock(a, 'staging')['d1_databases'] as Record<string, Json>[])[0]!['database_id'] = 'different';
    a['compatibility_date'] = '2020-01-01';
    const msgs = checkCrossConfig(p, a).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/compatibility_date must match/);
    expect(msgs).toMatch(/CITY_TIME_ZONE differs/);
    expect(msgs).toMatch(/same D1 database/);
  });
  it('refuses staging and production sharing a database id', () => {
    const p = pub();
    (envBlock(p, 'staging')['d1_databases'] as Record<string, Json>[])[0]!['database_id'] = 'real-id-1';
    (envBlock(p, 'production')['d1_databases'] as Record<string, Json>[])[0]!['database_id'] = 'real-id-1';
    expect(checkCrossConfig(p, admin()).some((i) => /share a database id/.test(i.message))).toBe(true);
  });
});

describe('deploy readiness', () => {
  it('refuses placeholders in the chosen environment', () => {
    const issues = checkDeployReadiness('public', pub(), 'staging', '2026-11-30');
    expect(issues.length).toBeGreaterThan(5);
    expect(issues.some((i) => /database_id is still a placeholder/.test(i.message))).toBe(true);
    expect(issues.some((i) => /PUBLIC_ORIGIN/.test(i.message))).toBe(true);
  });
  it('accepts a fully populated block with https origins', () => {
    const c = pub();
    const b = envBlock(c, 'production');
    (b['d1_databases'] as Record<string, Json>[])[0]!['database_id'] = 'abc123';
    for (const k of Object.keys(varsOf(b))) if (varsOf(b)[k] === 'OWNER_SUPPLIED') varsOf(b)[k] = k.endsWith('_ORIGIN') ? 'https://example.org' : 'filled';
    expect(checkDeployReadiness('public', c, 'production', '2026-11-30')).toEqual([]);
  });
  it('requires https origins and a non-future compatibility date', () => {
    const c = pub();
    varsOf(envBlock(c, 'production'))['PUBLIC_ORIGIN'] = 'http://localhost:8787';
    c['compatibility_date'] = '2027-01-01';
    const msgs = checkDeployReadiness('public', c, 'production', '2026-11-30').map((i) => i.message).join('\n');
    expect(msgs).toMatch(/PUBLIC_ORIGIN must be an https origin/);
    expect(msgs).toMatch(/compatibility_date/);
  });
});
