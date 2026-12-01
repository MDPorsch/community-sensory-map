// Covers: SM-002 against the real database: the page is rendered from one read, the API answers from a second read, and
// between them a place is published, another archived, and a third gets a new approved observation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPublicCards } from '../../packages/shared/src/aggregation.ts';
import { loadPublicSnapshot } from '../../packages/shared/src/db.ts';
import { applyFilters, EMPTY_FILTER } from '../../packages/shared/src/filtering.ts';
import { cardRevision, hydrate, reconcile, toListCard, validateListPayload } from '../../packages/shared/src/list-model.ts';
import type { ListCard } from '../../packages/shared/src/list-model.ts';
import { buildFixtures, fixtureInserts, TEST_TODAY } from '../fixtures/index.ts';
import { applyMigrations, openTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';

const fx = buildFixtures();
const id = (k: string) => fx.names[k] as string;
let t: TestDb;

beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  await t.db.batch(fixtureInserts(fx).map((i) => t.db.prepare(i.sql).bind(...i.params)));
});
afterAll(async () => {
  await t.dispose();
});

const read = async () => {
  const s = await loadPublicSnapshot(t.db, TEST_TODAY);
  return buildPublicCards(s.locations, s.facilities, s.observations, TEST_TODAY);
};
const asApi = (cards: unknown) => JSON.parse(JSON.stringify({ data: { locations: cards, framework_version: '1.0', window_days: 365 } })) as unknown;

describe('SM-002: publication, archival and new evidence between the page render and the API read', () => {
  it('detects all three changes, hides the archived place, and never reports a match for a card that is not on the page', async () => {
    const first = await read(); // request 1: what the server rendered into the page
    const rendered = first.map((c) => ({ id: c.id, rev: cardRevision(toListCard(c)) }));
    expect(reconcile(rendered, (validateListPayload(asApi(first.map(toListCard))) as { cards: ListCard[] }).cards).inSync).toBe(true);

    // ...time passes...
    await t.db.prepare("UPDATE locations SET status = 'archived' WHERE id = ?").bind(id('park')).run(); // archived
    await t.db.prepare("UPDATE locations SET status = 'published', longitude = -29.5, latitude = 10.5 WHERE id = ?").bind(id('draft')).run(); // published
    await t.db
      .prepare(`INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, mode, status, reviewer_id, reviewed_at, created_at, updated_at) VALUES ('drift-obs-1', ?, 'community', '1.0', ?, 'late', 5, 'quick', 'approved', 'r', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`)
      .bind(id('cafe'), TEST_TODAY)
      .run(); // new evidence

    const second = await read(); // request 2: what /api/v1/locations now returns
    const checked = validateListPayload(asApi(second.map(toListCard)));
    if (!checked.ok) throw new Error(`the API payload must stay valid: ${checked.reason}`);
    const r = reconcile(rendered, checked.cards);

    expect(r.inSync).toBe(false);
    expect(r.withdrawn).toEqual([id('park')]);
    expect(r.added).toEqual([id('draft')]);
    expect(r.changed).toEqual([id('cafe')]);

    const onPage = new Set(first.map((c) => c.id));
    const all = applyFilters(r.usable.map(hydrate), EMPTY_FILTER);
    expect(all.matches.every((c) => onPage.has(c.id))).toBe(true);
    expect(all.matches.map((c) => c.id)).not.toContain(id('park'));
    expect(all.matches.map((c) => c.id)).not.toContain(id('draft'));
    expect(all.matches).toHaveLength(first.length - 1); // exactly the archived place is missing

    // A search that only the newly published place satisfies finds nothing on this page, although the API knows it.
    expect(checked.cards.some((c) => c.name.includes('Draft Venue'))).toBe(true);
    expect(applyFilters(r.usable.map(hydrate), { ...EMPTY_FILTER, query: 'Draft Venue' }).matches).toHaveLength(0);
    // The place with new evidence is evaluated on the FRESH data (a late-evening visit now exists).
    const fresh = hydrate(r.usable.find((c) => c.id === id('cafe'))!);
    expect(fresh.community.bands.late.count).toBe(1);
  });
});
