// Covers: G-26. The counts-per-group path (what the database now produces) gives EXACTLY what looping over every observation
// gives. Checked here without a database over many seeded random datasets (partial ratings, every time of day, both sources,
// places with no evidence, places that only have one source), so it cannot drift from the row path unnoticed.
import { describe, expect, it } from 'vitest';
import { buildPublicCards, buildPublicCardsFromGroups, summarizeEvidence, summarizeGroups } from '../../packages/shared/src/aggregation.ts';
import type { EligibleObservation, EvidenceGroupLike, FacilityRow, LocationRow } from '../../packages/shared/src/aggregation.ts';
import { CATEGORY_IDS, TIME_BANDS } from '../../packages/shared/src/framework.ts';
import type { CategoryId, Rating, Ratings, Source } from '../../packages/shared/src/framework.ts';

const TODAY = '2026-11-30';

/** A small deterministic generator, so a failure can be reproduced from its seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dataset(seed: number) {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const locations: LocationRow[] = [];
  const observations: EligibleObservation[] = [];
  const places = 1 + Math.floor(r() * 6);
  for (let p = 0; p < places; p++) {
    const id = `loc-${seed}-${p}`;
    locations.push({
      id, name: `Place ${p}`, address: 'x', category: 'library', longitude: -29.5, latitude: 10.5, status: 'published', verification: p % 2 === 0 ? 'official' : 'community', operational_status: 'open',
      refuge_status: 'unknown', official_approval_at: p % 2 === 0 ? '2026-01-01T00:00:00Z' : null, last_official_visit: r() < 0.5 ? '2026-10-01' : null, last_community_visit: r() < 0.5 ? '2026-11-01' : null,
    } as LocationRow);
    const n = Math.floor(r() * 30);
    for (let i = 0; i < n; i++) {
      const ratings = {} as Ratings;
      for (const c of CATEGORY_IDS) ratings[c] = r() < 0.35 ? null : ((1 + Math.floor(r() * 5)) as Rating);
      observations.push({
        id: `o-${seed}-${p}-${i}`, location_id: id, source: (r() < 0.3 ? 'official' : 'community') as Source, framework_version: '1.0', status: 'approved',
        visit_date: `2026-${String(1 + Math.floor(r() * 11)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, time_band: pick(TIME_BANDS), ratings,
      });
    }
  }
  return { locations, observations };
}

/** What the database does: count per (place, source, time of day). */
function group(observations: readonly EligibleObservation[]): EvidenceGroupLike[] {
  const groups = new Map<string, EvidenceGroupLike>();
  for (const o of observations) {
    const key = `${o.location_id}|${o.source}|${o.time_band}`;
    let g = groups.get(key);
    if (!g) {
      const counts = {} as EvidenceGroupLike['counts'];
      for (const c of CATEGORY_IDS) counts[c] = [0, 0, 0, 0, 0];
      groups.set(key, (g = { location_id: o.location_id, source: o.source, time_band: o.time_band, n: 0, max_date: o.visit_date, counts }));
    }
    g.n += 1;
    if (o.visit_date > g.max_date) g.max_date = o.visit_date;
    for (const c of CATEGORY_IDS) {
      const v = o.ratings[c as CategoryId];
      if (v !== null) g.counts[c][v - 1] = (g.counts[c][v - 1] as number) + 1;
    }
  }
  return [...groups.values()];
}

describe('counts per group equal the row-by-row summary', () => {
  it('for 300 random datasets, every card and every field', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { locations, observations } = dataset(seed);
      const facilities: FacilityRow[] = [];
      const inWindow = observations.filter((o) => o.visit_date >= '2025-12-01' && o.visit_date <= TODAY);
      const rows = buildPublicCards(locations, facilities, inWindow, TODAY);
      const counted = buildPublicCardsFromGroups(locations, facilities, group(inWindow));
      expect(counted, `seed ${seed}`).toEqual(rows);
    }
  });
  it('an empty evidence set is the same as no observations', () => {
    expect(summarizeGroups([])).toEqual(summarizeEvidence([], 'community', TODAY));
  });
  it('skips places that are not published or have no position, as the row path does', () => {
    const { locations } = dataset(7);
    const odd = [{ ...locations[0], status: 'draft' }, { ...locations[0], id: 'no-pin', latitude: null }] as LocationRow[];
    expect(buildPublicCardsFromGroups(odd, [], [])).toEqual([]);
    expect(buildPublicCards(odd, [], [], TODAY)).toEqual([]);
  });
});
