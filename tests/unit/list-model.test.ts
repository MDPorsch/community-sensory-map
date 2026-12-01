// Covers: the lightweight list read model (owner decision 1 Dec 2026) and review findings SM-002 and SM-003:
//  - it loses nothing the filter or the words use (equivalence with the full read model),
//  - it is much smaller,
//  - a malformed payload is rejected before any filtering (structure and invariants),
//  - reconciliation between the server-rendered page and a later API read (publication, archival, changed evidence).
import { describe, expect, it } from 'vitest';
import { cardEvidenceView } from '../../packages/shared/src/card-view.ts';
import { applyFilters, EMPTY_FILTER, evaluateCard } from '../../packages/shared/src/filtering.ts';
import type { FilterState } from '../../packages/shared/src/filtering.ts';
import { cardRevision, hydrate, MAX_CARDS, reconcile, toListCard, validateListPayload } from '../../packages/shared/src/list-model.ts';
import type { ListCard } from '../../packages/shared/src/list-model.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards } = fixtureCards();
const lists = cards.map(toListCard);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const payload = (locations: unknown[] = clone(lists)) => ({ data: { locations, framework_version: '1.0', generated_at: 'x', window_days: 365 } });
const reason = (body: unknown): string => {
  const r = validateListPayload(body);
  if (r.ok) throw new Error('expected the payload to be rejected');
  return r.reason;
};

describe('the list model loses nothing the filter or the words use', () => {
  const states: FilterState[] = [
    EMPTY_FILTER,
    ...[[1], [2], [1, 2], [3], [4, 5], [5]].map((r): FilterState => ({ ...EMPTY_FILTER, ratings: { sound_level: r as never } })),
    { ...EMPTY_FILTER, ratings: { lighting_level: [3], crowd_level: [1, 2] } },
    { ...EMPTY_FILTER, ratings: { smell: [1, 2], exit_refuge: [1, 2] } },
    ...(['morning', 'midday', 'afternoon', 'evening', 'late'] as const).map((time): FilterState => ({ ...EMPTY_FILTER, time })),
    { ...EMPTY_FILTER, source: 'community', ratings: { sound_level: [1, 2] } },
    { ...EMPTY_FILTER, source: 'official', time: 'evening' },
    { ...EMPTY_FILTER, refuge: true },
    { ...EMPTY_FILTER, facilities: { step_free: ['present'] } },
    { ...EMPTY_FILTER, query: 'cafe' },
    { ...EMPTY_FILTER, categories: ['library'] },
  ];
  it('gives the same match, insufficient and mismatch results for every place and every filter state', () => {
    for (const f of states) {
      for (const [i, full] of cards.entries()) {
        expect(evaluateCard(hydrate(lists[i]!), f), `${full.name} ${JSON.stringify(f)}`).toBe(evaluateCard(full, f));
      }
      const a = applyFilters(cards, f);
      const b = applyFilters(lists.map(hydrate), f);
      expect(b.matches.map((c) => c.id)).toEqual(a.matches.map((c) => c.id));
      expect(b.insufficient.map((c) => c.id)).toEqual(a.insufficient.map((c) => c.id));
      expect(b.mismatchCount).toBe(a.mismatchCount);
    }
  });
  it('produces identical card words for every place, source and time of day', () => {
    for (const [i, full] of cards.entries()) {
      for (const source of ['auto', 'official', 'community'] as const) {
        for (const time of [null, 'morning', 'midday', 'afternoon', 'evening', 'late'] as const) {
          expect(cardEvidenceView(hydrate(lists[i]!), { source, time })).toEqual(cardEvidenceView(full, { source, time }));
        }
      }
    }
  });
  it('round-trips facilities and the quiet-space fact', () => {
    for (const [i, full] of cards.entries()) {
      const h = hydrate(lists[i]!);
      expect(h.facilities).toEqual(full.facilities);
      expect(h.refuge_status).toBe(full.refuge_status);
    }
  });
});

describe('the list payload is much smaller than the full read model', () => {
  it('is about a fifth of the size per place and well under 2 KB', () => {
    const full = cards.reduce((n, c) => n + JSON.stringify(c).length, 0);
    const slim = lists.reduce((n, c) => n + JSON.stringify(c).length, 0);
    expect(slim / full).toBeLessThan(0.25);
    expect(slim / lists.length).toBeLessThan(2000);
  });
  it('leaves nothing out of an empty evidence set, and carries no distributions, medians or ratings counts', () => {
    const none = toListCard(cardFrom([]));
    expect(none.official).toEqual({ n: 0 });
    expect(none.community).toEqual({ n: 0 });
    expect(JSON.stringify(lists)).not.toMatch(/distribution|median|unknown_count|total_observations|framework|notes/);
  });
});

describe('SM-003: validateListPayload accepts the real list model', () => {
  it('accepts every fixture place and an empty list', () => {
    const r = validateListPayload(payload());
    expect(r.ok && r.cards).toHaveLength(cards.length);
    expect(validateListPayload(payload([])).ok).toBe(true);
  });
});

describe('SM-003: malformed nested payloads are rejected before any filtering', () => {
  const mutate = (fn: (first: Record<string, any>) => void): unknown => {
    const body = payload();
    fn(body.data.locations[0] as unknown as Record<string, any>);
    return body;
  };
  const withData = (fn: (c: Record<string, any>) => void): unknown => mutate((c) => fn(c['official'].n > 0 ? c : c));
  const cases: [string, unknown, RegExp][] = [
    ['null body', null, /not an object/],
    ['array body', [], /not an object/],
    ['no data', {}, /data missing/],
    ['locations is not a list', { data: { locations: {} } }, /not a list/],
    ['locations is null', { data: { locations: null } }, /not a list/],
    ['a location is a string', payload(['x']), /not an object/],
    ['a location is null', payload([null]), /not an object/],
    ['too many locations', payload(Array.from({ length: MAX_CARDS + 1 }, (_, i) => ({ ...clone(lists[0]), id: `id-${i}` }))), /too many/],
    ['missing id', mutate((c) => delete c['id']), /\.id/],
    ['empty id', mutate((c) => (c['id'] = '')), /\.id/],
    ['numeric name', mutate((c) => (c['name'] = 7)), /name/],
    ['unknown category', mutate((c) => (c['category'] = 'casino')), /category/],
    ['coordinates as strings', mutate((c) => (c['latitude'] = '10.5')), /coordinates/],
    ['non-finite coordinate', mutate((c) => (c['longitude'] = null)), /coordinates/],
    ['unknown verification', mutate((c) => (c['verification'] = 'maybe')), /verification/],
    ['unknown operational status', mutate((c) => (c['operational_status'] = 'closed')), /operational_status/],
    ['bad last_observed', mutate((c) => (c['last_observed'] = '20 Nov')), /last_observed/],
    ['bad refuge status', mutate((c) => (c['refuge_status'] = 'yes')), /refuge_status/],
    ['facilities missing', mutate((c) => delete c['facilities']), /facilities/],
    ['facilities too short', mutate((c) => (c['facilities'] = 'pau')), /facilities/],
    ['facilities with a bad letter', mutate((c) => (c['facilities'] = 'ppppppppx')), /facilities/],
    ['official evidence missing', mutate((c) => delete c['official']), /official missing/],
    ['community evidence is a string', mutate((c) => (c['community'] = 'none')), /community missing/],
    ['evidence count is a string', mutate((c) => (c['official'].n = '2')), /official missing/],
    ['an empty evidence set carrying data', mutate((c) => (c['community'] = { n: 0, m: [1, 1, 1, 1, 1, 1, 1, 1] })), /has data but no observations/],
    ['masks missing', mutate((c) => delete c['official'].m), /official\.m/],
    ['masks too short', mutate((c) => (c['official'].m = [1, 2])), /official\.m/],
    ['a mask out of range', mutate((c) => (c['official'].m[0] = 99)), /official\.m/],
    ['masks not numbers', mutate((c) => (c['official'].m = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])), /official\.m/],
    ['unknown count above the total', mutate((c) => (c['official'].u[0] = 99)), /official\.u/],
    ['a mask that disagrees with the unknown count', mutate((c) => (c['official'].m[0] = 0)), /disagrees with the unknown count/],
    ['bands missing', mutate((c) => delete c['official'].b), /official\.b/],
    ['a band missing', mutate((c) => c['official'].b.pop()), /official\.b/],
    ['a band is not a tuple', mutate((c) => (c['official'].b[0] = 5)), /official\.b\[0\]/],
    ['a band count above the total', mutate((c) => (c['official'].b[0][0] = 99)), /official\.b\[0\]/],
    ['an empty band carrying data', mutate((c) => (c['official'].b[5] = [0, [1], [0]])), /is empty but has data/],
    ['bands that do not add up', mutate((c) => (c['official'].b[1][0] += 1)), /add up|values|disagrees/],
  ];
  it.each(cases)('rejects: %s', (_name, body, pattern) => {
    void withData;
    expect(reason(body)).toMatch(pattern);
  });
  it('rejects a repeated id', () => {
    expect(reason(payload([clone(lists[0]), clone(lists[0])]))).toMatch(/repeated/);
  });
  it('never throws, whatever it is given', () => {
    for (const v of [undefined, 1, 'x', true, [], [[]], { data: [] }, { data: { locations: [undefined] } }, Symbol.iterator.toString()]) {
      expect(() => validateListPayload(v)).not.toThrow();
      expect(validateListPayload(v).ok).toBe(false);
    }
  });
  it('a payload that passes validation can always be hydrated and filtered without throwing', () => {
    const r = validateListPayload(payload());
    if (!r.ok) throw new Error('fixture payload must validate');
    expect(() => applyFilters(r.cards.map(hydrate), { ...EMPTY_FILTER, ratings: { sound_level: [1, 2, 3, 4, 5] }, time: 'morning', source: 'community' })).not.toThrow();
  });
});

describe('SM-002: reconcile the rendered page with a later API read', () => {
  const render = (list: readonly ListCard[]) => list.map((c) => ({ id: c.id, rev: cardRevision(c) }));

  it('is in sync when nothing changed', () => {
    const r = reconcile(render(lists), clone(lists));
    expect(r.inSync).toBe(true);
    expect(r.usable).toHaveLength(lists.length);
    expect([r.withdrawn, r.added, r.changed]).toEqual([[], [], []]);
  });

  it('PUBLICATION between requests: a new place is not usable (it has no card) and is reported as added', () => {
    const fresh = { ...clone(lists[0]!), id: 'newly-published', name: 'Fictional Newly Published' };
    const r = reconcile(render(lists), [...clone(lists), fresh]);
    expect(r.inSync).toBe(false);
    expect(r.added).toEqual(['newly-published']);
    expect(r.usable.map((c) => c.id)).not.toContain('newly-published');
    expect(applyFilters(r.usable.map(hydrate), { ...EMPTY_FILTER, query: 'newly published' }).matches).toHaveLength(0);
    expect(applyFilters(r.usable.map(hydrate), EMPTY_FILTER).matches).toHaveLength(lists.length);
  });

  it('ARCHIVAL between requests: a place that left the API is withdrawn and never matched', () => {
    const gone = lists[3]!;
    const r = reconcile(render(lists), clone(lists).filter((c) => c.id !== gone.id));
    expect(r.inSync).toBe(false);
    expect(r.withdrawn).toEqual([gone.id]);
    expect(applyFilters(r.usable.map(hydrate), EMPTY_FILTER).matches.map((c) => c.id)).not.toContain(gone.id);
  });

  it('publication and archival at once are both reported, and counts only ever describe cards on the page', () => {
    const gone = lists[0]!;
    const fresh = { ...clone(lists[1]!), id: 'new-1' };
    const r = reconcile(render(lists), [...clone(lists).filter((c) => c.id !== gone.id), fresh]);
    expect([r.withdrawn, r.added]).toEqual([[gone.id], ['new-1']]);
    const onPage = new Set(lists.map((c) => c.id));
    const result = applyFilters(r.usable.map(hydrate), EMPTY_FILTER);
    expect(result.matches.every((c) => onPage.has(c.id))).toBe(true);
    expect(result.matches.length + 1).toBe(lists.length);
  });

  it('changed evidence is detected by revision (a new observation was approved between requests)', () => {
    const before = toListCard(cardFrom([obs({ r: { sound_level: 2 } })]));
    const after = toListCard(cardFrom([obs({ r: { sound_level: 2 } }), obs({ r: { sound_level: 5 }, time_band: 'late' })]));
    expect(validateListPayload(payload([after])).ok).toBe(true);
    const r = reconcile(render([before]), clone([after]));
    expect(r.changed).toEqual([after.id]);
    expect(r.usable).toHaveLength(1);
    expect(reconcile(render([before]), clone([before])).inSync).toBe(true);
  });

  it('a card rendered without a revision is treated as changed (safe default); revisions are deterministic and sensitive', () => {
    expect(reconcile(lists.map((c) => ({ id: c.id, rev: '' })), clone(lists)).changed).toHaveLength(lists.length);
    expect(cardRevision(lists[0])).toBe(cardRevision(clone(lists[0])));
    expect(cardRevision(lists[0])).toMatch(/^[0-9a-f]{8}$/);
    const edited = clone(lists[0]!);
    edited.refuge_status = edited.refuge_status === 'present' ? 'absent' : 'present';
    expect(cardRevision(edited)).not.toBe(cardRevision(lists[0]));
    expect(new Set(lists.map(cardRevision)).size).toBe(lists.length);
  });
});
