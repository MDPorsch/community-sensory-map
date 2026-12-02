// The FICTIONAL seed (local rehearsals only; the staging site uses the real pilot places, see pilot-seed.test.ts) is real SQL that
// works on the real schema: against a fresh database it gives a public list of fifteen made-up places across the pilot area,
// official and community evidence apart, and a few things waiting for review, intake paused.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPublicCardsFromGroups } from '../../packages/shared/src/aggregation.ts';
import { loadPublicGroups } from '../../packages/shared/src/db.ts';
import { fictionalSeedSql } from '../../scripts/lib/staging-seed.ts';
import { applyMigrations, openTestDb, splitStatements } from './harness.ts';
import type { TestDb } from './harness.ts';

const BOUNDS = [-1.69, 54.935, -1.55, 55.015] as const;
const TODAY = new Date().toISOString().slice(0, 10);
let t: TestDb;
beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  const statements = splitStatements(fictionalSeedSql(BOUNDS, TODAY));
  for (let i = 0; i < statements.length; i += 40) await t.db.batch(statements.slice(i, i + 40).map((sql) => t.db.prepare(sql)));
}, 120_000);
afterAll(async () => {
  await t.dispose();
});

describe('the fictional seed against the real schema', () => {
  it('gives fifteen public places inside the boundary, with official, community, stale, closed and empty cases', async () => {
    const g = await loadPublicGroups(t.db, TODAY);
    const cards = buildPublicCardsFromGroups(g.locations, g.facilities, g.groups);
    expect(cards).toHaveLength(15);
    for (const c of cards) {
      expect(c.name).toMatch(/^Fictional/);
      expect(c.longitude).toBeGreaterThan(BOUNDS[0]);
      expect(c.longitude).toBeLessThan(BOUNDS[2]);
      expect(c.latitude).toBeGreaterThan(BOUNDS[1]);
      expect(c.latitude).toBeLessThan(BOUNDS[3]);
    }
    expect(cards.filter((c) => c.verification === 'official')).toHaveLength(4);
    expect(cards.filter((c) => c.official.total_observations > 0)).toHaveLength(3); // the fourth official place's assessments are over a year old
    expect(cards.filter((c) => c.community.total_observations > 0).length).toBeGreaterThanOrEqual(11);
    expect(cards.filter((c) => c.community.total_observations === 0 && c.official.total_observations === 0)).toHaveLength(1); // nothing recorded yet
    expect(cards.some((c) => c.operational_status === 'temporarily_closed')).toBe(true);
    const bands = new Set(cards.flatMap((c) => Object.entries(c.community.bands).filter(([, b]) => b.count > 0).map(([band]) => band)));
    expect(bands.size).toBeGreaterThanOrEqual(4);
  });
  it('leaves things to review, visitor sharing paused, no audit history and no real staff identity', async () => {
    const n = async (sql: string) => Number((await t.db.prepare(sql).first<{ n: number }>())?.n);
    expect(await n("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending'")).toBeGreaterThanOrEqual(2);
    expect(await n("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'")).toBe(2);
    expect(await n("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'")).toBe(1);
    expect(await n('SELECT paused AS n FROM intake_settings WHERE id = 1')).toBe(1);
    expect(await n('SELECT COUNT(*) AS n FROM moderation_log')).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM observations WHERE (assessor_id IS NOT NULL AND assessor_id NOT LIKE 'staging-%') OR (reviewer_id IS NOT NULL AND reviewer_id NOT LIKE 'staging-%')")).toBe(0);
  });
});
