// The demonstration evidence: simulated, plentiful, varied, tagged beyond doubt, and kept apart from the real places' own facts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS } from '../../packages/shared/src/framework.ts';
import { parseAdminConfig, parsePublicConfig } from '../../packages/shared/src/config.ts';
import { DEMO_ID_PREFIX, DEMO_REQUEST_PREFIX, DEMO_STAFF_PREFIX, demoEvidence } from '../../scripts/lib/demo-evidence.ts';
import { DEMO_DB_NAME, DEMO_GUARD_SQL, DEMO_SENTINEL, STAGING_DB_NAME, STAGING_DEMO_GUARD_SQL, demoFixtures, demoResetBlockers, demoResetSql, demoSeedSql, stagingDemoBlockers, stagingDemoRemoveSql, stagingDemoSql } from '../../scripts/lib/demo-seed.ts';
import { PILOT_ID_PREFIX, PILOT_PLACES, pilotFixtures, pilotId } from '../../scripts/lib/pilot-places.ts';

const TODAY = '2026-12-03';
const ev = demoEvidence(TODAY);
const official = ev.observations.filter((o) => o['source'] === 'official');
const community = ev.observations.filter((o) => o['source'] === 'community');
const approved = (rows: typeof community) => rows.filter((o) => o['status'] === 'approved');
const read = (p: string) => readFileSync(resolve(import.meta.dirname, '../..', p), 'utf8');

describe('how much evidence there is', () => {
  it('is 30 structured assessments (two per real place), about 150 approved visitor reports and about 10 waiting for review', () => {
    expect(official).toHaveLength(30);
    expect(official.every((o) => o['status'] === 'approved')).toBe(true);
    expect(approved(community).length).toBeGreaterThanOrEqual(145);
    expect(approved(community).length).toBeLessThanOrEqual(155);
    expect(community.filter((o) => o['status'] === 'pending')).toHaveLength(10);
  });
  it('has three example suggestions and three example correction requests, all waiting for a person', () => {
    expect(ev.suggestions).toHaveLength(3);
    expect(ev.corrections).toHaveLength(3);
    for (const r of [...ev.suggestions, ...ev.corrections]) expect(r['status']).toBe('pending');
    for (const s of ev.suggestions) expect(String(s['note'])).toMatch(/Simulated/);
  });
  it('gives every real place evidence, in very different amounts', () => {
    const per = PILOT_PLACES.map((_, i) => approved(community).filter((o) => o['location_id'] === pilotId(i)).length);
    expect(per.every((n) => n >= 3)).toBe(true);
    expect(Math.min(...per)).toBeLessThanOrEqual(5);
    expect(Math.max(...per)).toBeGreaterThanOrEqual(18);
    expect(new Set(per).size).toBeGreaterThanOrEqual(8);
  });
});

describe('what the evidence covers', () => {
  it('rates all eight characteristics, with skipped answers left empty and never turned into zero', () => {
    for (const c of CATEGORY_IDS) {
      expect(ev.observations.some((o) => typeof o[c] === 'number'), c).toBe(true);
      for (const o of ev.observations) expect([null, 1, 2, 3, 4, 5], `${c}`).toContain(o[c]);
    }
    expect(community.some((o) => o['smell'] === null)).toBe(true);
    expect(official.every((o) => CATEGORY_IDS.every((c) => typeof o[c] === 'number'))).toBe(true);
  });
  it('covers every time of day and a range of weather and conditions', () => {
    const bands = new Set(ev.observations.map((o) => o['time_band']));
    for (const b of ['morning', 'midday', 'afternoon', 'evening', 'late']) expect(bands, b).toContain(b);
    expect(new Set(ev.observations.map((o) => o['weather'])).size).toBeGreaterThanOrEqual(4);
    expect(new Set(ev.observations.map((o) => o['unusual_conditions'])).size).toBeGreaterThanOrEqual(3);
  });
  it('includes conflicting experiences: some places mix quiet and busy visits', () => {
    const places = PILOT_PLACES.filter((_, i) => {
      const sounds = approved(community).filter((o) => o['location_id'] === pilotId(i)).map((o) => o['sound_level'] as number | null).filter((n): n is number => n !== null);
      return sounds.length >= 4 && Math.max(...sounds) - Math.min(...sounds) >= 3;
    });
    expect(places.length).toBeGreaterThanOrEqual(5);
  });
  it('keeps every visit date inside the 365 days the summaries use, and none in the future', () => {
    for (const o of ev.observations) {
      expect(String(o['visit_date']) <= TODAY).toBe(true);
      expect(String(o['visit_date']) >= '2026-05-01').toBe(true);
    }
  });
});

describe('the structured assessments keep the framework rules and are never genuine verification', () => {
  it('are two per place on different days and times of day, by different assessors and reviewers', () => {
    PILOT_PLACES.forEach((_, i) => {
      const two = official.filter((o) => o['location_id'] === pilotId(i));
      expect(two).toHaveLength(2);
      const [a, b] = two as [Record<string, unknown>, Record<string, unknown>];
      expect(a['visit_date']).not.toBe(b['visit_date']);
      expect(a['time_band']).not.toBe(b['time_band']);
      expect(a['assessor_id']).not.toBe(b['assessor_id']);
      expect(a['reviewer_id']).not.toBe(b['reviewer_id']);
      for (const o of two) {
        expect(o['mode']).toBe('detailed');
        expect(o['reviewer_id']).not.toBe(o['assessor_id']);
        expect(String(o['public_note'])).toMatch(/^Simulated/);
      }
    });
  });
  it('leave every real place community-labelled, with no approval, so nothing is ever marked officially verified', () => {
    for (const l of demoFixtures(TODAY).locations) expect(l).toMatchObject({ verification: 'community', official_approval_by: null, official_obs_1: null, official_obs_2: null });
  });
});

describe('everything is tagged so it can never pass for, or migrate into, real data', () => {
  it('uses only demonstration ids, request ids and staff ids, none the same as the real places ids', () => {
    for (const row of [...ev.observations, ...ev.suggestions, ...ev.corrections]) {
      expect(String(row['id'])).toMatch(new RegExp(`^${DEMO_ID_PREFIX}`));
      if (row['request_id'] !== null && row['request_id'] !== undefined) expect(String(row['request_id'])).toMatch(new RegExp(`^${DEMO_REQUEST_PREFIX}`));
      for (const k of ['assessor_id', 'reviewer_id'] as const) if (row[k] !== null && row[k] !== undefined) expect(String(row[k])).toMatch(new RegExp(`^${DEMO_STAFF_PREFIX}`));
    }
    expect(DEMO_ID_PREFIX).not.toBe(PILOT_ID_PREFIX);
    expect(new Set([...ev.observations, ...ev.suggestions, ...ev.corrections].map((r) => r['id'])).size).toBe(ev.observations.length + 6);
  });
  it('is generated the same way every time', () => {
    expect(JSON.stringify(demoEvidence(TODAY))).toBe(JSON.stringify(demoEvidence(TODAY)));
  });
  it('does not touch the real places: their rows are exactly the staging rows', () => {
    expect(JSON.stringify(demoFixtures(TODAY).locations)).toBe(JSON.stringify(pilotFixtures(TODAY).locations));
    expect(JSON.stringify(demoFixtures(TODAY).facilities)).toBe(JSON.stringify(pilotFixtures(TODAY).facilities));
  });
  it('says what it is in the seed file, and holds no contact detail', () => {
    const sql = demoSeedSql(TODAY);
    expect(sql).toMatch(/^-- DEMONSTRATION SEED: the 15 real pilot places with SIMULATED sensory observations\./);
    expect(sql).toContain("updated_by = 'demo-setup'");
    expect(sql).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
  });
});

describe('the demonstration can only be reset where it is a demonstration', () => {
  it('refuses a database without the demonstration marker, and one with places that are not the real ones', () => {
    expect(demoResetBlockers({ sentinel: 1, other_places: 0 })).toEqual([]);
    expect(demoResetBlockers({ sentinel: 0, other_places: 0 })).toHaveLength(1);
    expect(demoResetBlockers({ sentinel: 1, other_places: 2 })).toHaveLength(1);
    expect(demoResetBlockers({ sentinel: 1, other_places: 2 }, true)).toEqual([]);
    expect(demoResetBlockers(undefined)).toEqual(['the database could not be read']);
    expect(DEMO_GUARD_SQL).toContain(DEMO_SENTINEL);
  });
  it('deletes children before parents, leaves the schema and the intake switch alone, and records that it happened', () => {
    const sql = demoResetSql(TODAY);
    const order = ['moderation_log', 'corrections', 'suggestions', 'observations', 'facilities', 'locations'].map((t) => sql.indexOf(`DELETE FROM ${t};`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(sql).not.toMatch(/DROP |DELETE FROM intake_settings|ALTER /);
    expect(sql).toContain("'demo_reset'");
  });
  it('is wired to the demonstration database name only, never to staging or production', () => {
    const cli = read('scripts/demo.ts');
    expect(DEMO_DB_NAME).toBe('sensory-map-demo');
    expect(cli).toMatch(/Refusing: the database must be named/);
    const reset = cli.slice(cli.indexOf("command === 'audit' || command === 'reset'"));
    expect(reset.slice(reset.indexOf('} else {'))).not.toMatch(/sensory-map-staging|sensory-map-prod/); // the reset branch never names another database
  });
  it('is invisible to the generic staging command: it can load only the real places (simulated rows go in only through `npm run demo -- staging`, guarded)', () => {
    const staging = read('scripts/staging.ts');
    expect(staging).not.toMatch(/demo/i);
  });
});

describe('a demonstration can never be switched on in production', () => {
  const base = { APP_ENV: 'production', PUBLIC_ORIGIN: 'https://example.org', ADMIN_ORIGIN: 'https://admin.example.org', CITY_NAME: 'X', CITY_COUNTRY: 'X', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-1.69,54.935,-1.55,55.015]', ENABLE_CONTRIBUTIONS: 'false', ENABLE_SUGGESTIONS: 'false', ENABLE_CORRECTIONS: 'false', ENABLE_COMMUNITY_LOCATIONS: 'false', ACCESS_ISSUER: 'https://team.cloudflareaccess.com', ACCESS_AUD: 'aud' };
  it('is refused by both Workers, and anything but the literal true or false is an error', () => {
    for (const parse of [parsePublicConfig, parseAdminConfig]) {
      const r = parse({ ...base, DEMO_MODE: 'true' });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.problems.join(' ')).toMatch(/DEMO_MODE cannot be switched on in production/);
      const odd = parse({ ...base, DEMO_MODE: 'yes' });
      expect(odd.ok).toBe(false);
      expect(parse({ ...base }).ok).toBe(true);
      expect(parse({ ...base, DEMO_MODE: 'false' }).ok).toBe(true);
    }
  });
  it('is allowed in staging and local, where the page says so', () => {
    const r = parsePublicConfig({ ...base, APP_ENV: 'staging', DEMO_MODE: 'true' });
    expect(r.ok && r.config.demo).toBe(true);
    const p = parsePublicConfig({ ...base });
    expect(p.ok && p.config.demo).toBe(false);
  });
  it('has no demonstration switch in any committed deployment configuration', () => {
    for (const f of ['apps/public/wrangler.jsonc', 'apps/admin/wrangler.jsonc']) expect(read(f)).not.toMatch(/DEMO_MODE/);
  });
});

describe('the hosted demonstration on the staging address (owner decision, 3 Dec 2026)', () => {
  const sql = stagingDemoSql(TODAY);
  const insertTables = [...sql.matchAll(/^INSERT INTO ([a-z_]+) /gm)].map((m) => m[1]);
  it('adds approved observations only: the real places and their facts are never written, and nothing is left waiting in a moderation queue', () => {
    expect(new Set(insertTables)).toEqual(new Set(['observations']));
    expect(insertTables.length).toBe(ev.observations.filter((o) => o['status'] === 'approved').length);
    expect(sql).not.toMatch(/INSERT INTO (locations|facilities|suggestions|corrections|moderation_log|intake_settings)/);
    expect(sql).not.toMatch(/\bpending\b/);
    expect(sql).not.toMatch(/DROP |ALTER |DELETE FROM (locations|facilities|intake_settings|moderation_log|rate_counters)/);
  });
  it('says it is simulated and staging-only, tags every row, and holds no contact detail', () => {
    expect(sql).toMatch(/^-- SIMULATED RATINGS for the hosted demonstration/);
    expect(sql).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
    const ids = [...sql.matchAll(/^INSERT INTO observations \([^)]*\) VALUES \('([^']+)'/gm)].map((m) => m[1] as string);
    expect(ids.length).toBeGreaterThan(100);
    expect(ids.every((i) => i.startsWith(DEMO_ID_PREFIX))).toBe(true);
  });
  it('can be run again (it first removes its own rows) and removed again, touching exactly the reserved prefix and nothing else', () => {
    expect(sql.indexOf(stagingDemoRemoveSql())).toBeGreaterThan(0);
    expect(sql.indexOf(stagingDemoRemoveSql())).toBeLessThan(sql.indexOf('INSERT INTO observations'));
    const remove = stagingDemoRemoveSql();
    expect(remove.split('\n')).toHaveLength(3);
    for (const line of remove.split('\n')) expect(line).toMatch(new RegExp(`^DELETE FROM (observations|suggestions|corrections) WHERE id LIKE '${DEMO_ID_PREFIX}%';$`));
  });
  it('refuses unless the 15 real places are there and nothing genuine would be mixed with simulated rows', () => {
    const ok = { pilot_places: 15, other_places: 0, other_observations: 0, other_suggestions: 0, other_corrections: 0 };
    expect(stagingDemoBlockers(ok)).toEqual([]);
    expect(stagingDemoBlockers({ ...ok, pilot_places: 14 })).toHaveLength(1);
    expect(stagingDemoBlockers({ ...ok, other_places: 1 })).toHaveLength(1);
    expect(stagingDemoBlockers({ ...ok, other_observations: 1, other_suggestions: 2, other_corrections: 3 })).toHaveLength(3);
    expect(stagingDemoBlockers(undefined)).toEqual(['the database could not be read']);
    expect(STAGING_DEMO_GUARD_SQL).toContain(PILOT_ID_PREFIX);
    expect(STAGING_DEMO_GUARD_SQL).toContain(DEMO_ID_PREFIX);
  });
  it('is wired to the staging database only, after a backup, and only when the page will say simulated', () => {
    expect(STAGING_DB_NAME).toBe('sensory-map-staging');
    const cli = read('scripts/demo.ts');
    const start = cli.indexOf("command === 'staging' || command === 'staging-remove'");
    const branch = cli.slice(start, cli.indexOf("command === 'audit' || command === 'reset'"));
    expect(branch).not.toMatch(/sensory-map-prod|DEMO_DB_NAME/);
    expect(branch.indexOf("'d1', 'export'")).toBeGreaterThan(0);
    expect(branch.indexOf("'d1', 'export'")).toBeLessThan(branch.indexOf('--file'));
    expect(branch).toMatch(/DEMO_MODE=true is not set in staging\.env/);
    expect(branch).toMatch(/refuseUnsafe\(\)/);
  });
  it('is switched on from staging.env only, for the generated staging configuration: no committed file has it, production can never get it', () => {
    for (const f of ['apps/public/wrangler.jsonc', 'apps/admin/wrangler.jsonc']) expect(read(f)).not.toMatch(/DEMO_MODE/);
  });
});
