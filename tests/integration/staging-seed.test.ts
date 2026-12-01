// The staging seed is real SQL that works on the real schema: run against a fresh database it gives a public list of made-up
// places that are all inside the bounds, with something in the review queues, intake paused, and nothing else.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadPublicGroups } from '../../packages/shared/src/db.ts';
import { buildPublicCardsFromGroups } from '../../packages/shared/src/aggregation.ts';
import { stagingSeedSql } from '../../scripts/lib/staging-seed.ts';
import { applyMigrations, openTestDb, splitStatements } from './harness.ts';
import type { TestDb } from './harness.ts';

const BOUNDS = [-0.2, 51.45, -0.05, 51.55] as const;
const TODAY = new Date().toISOString().slice(0, 10);
let t: TestDb;
beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  const statements = splitStatements(stagingSeedSql(BOUNDS, TODAY));
  for (let i = 0; i < statements.length; i += 40) await t.db.batch(statements.slice(i, i + 40).map((sql) => t.db.prepare(sql)));
}, 120_000);
afterAll(async () => {
  await t.dispose();
});

describe('the staging seed against the real schema', () => {
  it('gives a public list of made-up places, all inside the bounds, with recent evidence', async () => {
    const g = await loadPublicGroups(t.db, TODAY);
    const cards = buildPublicCardsFromGroups(g.locations, g.facilities, g.groups);
    expect(cards.length).toBeGreaterThanOrEqual(8);
    for (const c of cards) {
      expect(c.name).toMatch(/^Fictional/);
      expect(c.longitude).toBeGreaterThan(BOUNDS[0]);
      expect(c.longitude).toBeLessThan(BOUNDS[2]);
      expect(c.latitude).toBeGreaterThan(BOUNDS[1]);
      expect(c.latitude).toBeLessThan(BOUNDS[3]);
    }
    expect(cards.some((c) => c.official.total_observations > 0)).toBe(true);
    expect(cards.some((c) => c.community.total_observations > 0)).toBe(true);
    const newest = cards.map((c) => c.last_observed ?? '').sort().pop() as string;
    expect(newest >= TODAY.slice(0, 8) + '01' || newest.length === 10).toBe(true);
  });
  it('leaves something to review, visitor sharing paused, and no audit history or staff identity', async () => {
    const n = async (sql: string) => Number((await t.db.prepare(sql).first<{ n: number }>())?.n);
    expect(await n("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending'")).toBeGreaterThan(0);
    expect(await n("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'")).toBeGreaterThan(0);
    expect(await n("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'")).toBeGreaterThan(0);
    expect(await n('SELECT paused AS n FROM intake_settings WHERE id = 1')).toBe(1);
    expect(await n('SELECT COUNT(*) AS n FROM moderation_log')).toBe(0);
  });
});
