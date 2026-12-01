// Covers: SM-003 (the read model is validated structurally before any filtering, so malformed nested payloads are
// rejected) and SM-002 (reconciliation between the server-rendered cards and a later API read: publication, archival,
// changed evidence, duplicates; nothing is ever reported for a card that is not on the page).
import { describe, expect, it } from 'vitest';
import type { LocationCard } from '../../packages/shared/src/aggregation.ts';
import { applyFilters, EMPTY_FILTER } from '../../packages/shared/src/filtering.ts';
import { cardRevision, MAX_CARDS, reconcile, validateLocationsPayload } from '../../packages/shared/src/snapshot.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards } = fixtureCards();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const payload = (locations: unknown[] = clone(cards)) => ({ data: { locations, framework_version: '1.0', generated_at: 'x', window_days: 365 } });
const reason = (body: unknown): string => {
  const r = validateLocationsPayload(body);
  if (r.ok) throw new Error('expected the payload to be rejected');
  return r.reason;
};

describe('SM-003: validateLocationsPayload accepts the real read model', () => {
  it('accepts every fixture card, round-tripped through JSON exactly as the API sends it', () => {
    const r = validateLocationsPayload(payload());
    expect(r.ok).toBe(true);
    expect(r.ok && r.cards).toHaveLength(cards.length);
  });
  it('accepts an empty list (no places published yet)', () => {
    expect(validateLocationsPayload(payload([])).ok).toBe(true);
  });
});

describe('SM-003: malformed nested payloads are rejected before any filtering', () => {
  const mutate = (fn: (first: Record<string, any>) => void): unknown => {
    const body = payload();
    fn(body.data.locations[0] as unknown as Record<string, any>);
    return body;
  };
  const cases: [string, unknown, RegExp][] = [
    ['null body', null, /not an object/],
    ['array body', [], /not an object/],
    ['no data', {}, /data missing/],
    ['locations is not a list', { data: { locations: {} } }, /not a list/],
    ['locations is null', { data: { locations: null } }, /not a list/],
    ['a location is a string', payload(['x']), /not an object/],
    ['a location is null', payload([null]), /not an object/],
    ['too many locations', payload(Array.from({ length: MAX_CARDS + 1 }, (_, i) => ({ ...clone(cards[0]), id: `id-${i}` }))), /too many/],
    ['unexpected window', { data: { locations: [], window_days: 30 } }, /window/],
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
    ['facilities missing', mutate((c) => delete c['facilities']), /facilities missing/],
    ['facilities null', mutate((c) => (c['facilities'] = null)), /facilities missing/],
    ['one facility missing', mutate((c) => delete c['facilities']['seating']), /facilities\.seating/],
    ['one facility has a bad status', mutate((c) => (c['facilities']['step_free'] = 'sometimes')), /facilities\.step_free/],
    ['official evidence missing', mutate((c) => delete c['official']), /official missing/],
    ['community evidence is a string', mutate((c) => (c['community'] = 'none')), /community missing/],
    ['overall missing', mutate((c) => delete c['community']['overall']), /overall missing/],
    ['a dimension missing', mutate((c) => delete c['community']['overall']['sound_level']), /overall\.sound_level missing/],
    ['dimension counts are strings', mutate((c) => (c['official']['overall']['sound_level']['count'] = '2')), /counts/],
    ['negative unknown count', mutate((c) => (c['official']['overall']['sound_level']['unknown_count'] = -1)), /counts/],
    ['distribution too short', mutate((c) => (c['official']['overall']['sound_level']['distribution'] = [1, 2])), /distribution/],
    ['distribution not numbers', mutate((c) => (c['official']['overall']['sound_level']['distribution'] = ['a', 'b', 'c', 'd', 'e'])), /distribution/],
    ['distribution does not add up', mutate((c) => (c['official']['overall']['sound_level']['distribution'][0] += 5)), /does not add up/],
    ['mask out of range', mutate((c) => (c['official']['overall']['sound_level']['mask'] = 99)), /mask/],
    ['mask contradicts the distribution', mutate((c) => (c['official']['overall']['sound_level']['mask'] = 0b11111)), /mask does not match/],
    ['median out of range', mutate((c) => (c['official']['overall']['sound_level']['median_low'] = 9)), /range/],
    ['total is not a number', mutate((c) => (c['community']['total_observations'] = 'many')), /total/],
    ['dimension counts do not add up to the total', mutate((c) => (c['community']['total_observations'] += 3)), /add up to the total|bands do not add up/],
    ['bands missing', mutate((c) => delete c['community']['bands']), /bands missing/],
    ['a band missing', mutate((c) => delete c['community']['bands']['late']), /bands\.late missing/],
    ['band count is a string', mutate((c) => (c['community']['bands']['morning']['count'] = 'x')), /bands\.morning/],
    ['band dimensions missing', mutate((c) => delete c['community']['bands']['morning']['dimensions']), /dimensions missing/],
    ['band dimension is null', mutate((c) => (c['community']['bands']['morning']['dimensions']['sound_level'] = null)), /bands\.morning\.sound_level/],
    ['band mask is not an integer', mutate((c) => (c['community']['bands']['morning']['dimensions']['sound_level']['mask'] = 1.5)), /bands\.morning\.sound_level/],
    ['band unknown exceeds the band size', mutate((c) => (c['official']['bands']['midday']['dimensions']['sound_level']['unknown_count'] = 50)), /exceeds/],
    ['bands do not add up', mutate((c) => (c['official']['bands']['midday']['count'] += 1)), /do not add up/],
  ];
  it.each(cases)('rejects: %s', (_name, body, pattern) => {
    expect(reason(body)).toMatch(pattern);
  });
  it('rejects a repeated id', () => {
    const two = [clone(cards[0]), clone(cards[0])];
    expect(reason(payload(two))).toMatch(/repeated/);
  });
  it('never throws, whatever it is given', () => {
    for (const v of [undefined, 1, 'x', true, [], [[]], { data: [] }, { data: { locations: [undefined] } }, Symbol.iterator.toString()]) {
      expect(() => validateLocationsPayload(v)).not.toThrow();
      expect(validateLocationsPayload(v).ok).toBe(false);
    }
  });
  it('a payload that passes validation can always be filtered without throwing', () => {
    const r = validateLocationsPayload(payload());
    if (!r.ok) throw new Error('fixture payload must validate');
    expect(() => applyFilters(r.cards, { ...EMPTY_FILTER, ratings: { sound_level: [1, 2, 3, 4, 5] }, time: 'morning', source: 'community' })).not.toThrow();
  });
});

describe('SM-002: reconcile the rendered page with a later API read', () => {
  const render = (list: readonly LocationCard[]) => list.map((c) => ({ id: c.id, rev: cardRevision(c) }));

  it('is in sync when nothing changed', () => {
    const r = reconcile(render(cards), clone(cards));
    expect(r.inSync).toBe(true);
    expect(r.usable).toHaveLength(cards.length);
    expect([r.withdrawn, r.added, r.changed]).toEqual([[], [], []]);
  });

  it('PUBLICATION between requests: a new place is not usable (it has no card) and is reported as added', () => {
    const fresh = { ...clone(cards[0]!), id: 'newly-published', name: 'Fictional Newly Published' };
    const r = reconcile(render(cards), [...clone(cards), fresh]);
    expect(r.inSync).toBe(false);
    expect(r.added).toEqual(['newly-published']);
    expect(r.usable.map((c) => c.id)).not.toContain('newly-published');
    // so no filter can ever report it as a match
    const result = applyFilters(r.usable, { ...EMPTY_FILTER, query: 'newly published' });
    expect(result.matches).toHaveLength(0);
    expect(applyFilters(r.usable, EMPTY_FILTER).matches).toHaveLength(cards.length);
  });

  it('ARCHIVAL between requests: a place that left the API is withdrawn and never matched', () => {
    const gone = cards[3]!;
    const r = reconcile(render(cards), clone(cards).filter((c) => c.id !== gone.id));
    expect(r.inSync).toBe(false);
    expect(r.withdrawn).toEqual([gone.id]);
    expect(r.usable.map((c) => c.id)).not.toContain(gone.id);
    expect(applyFilters(r.usable, EMPTY_FILTER).matches.map((c) => c.id)).not.toContain(gone.id);
  });

  it('publication and archival at once are both reported, and the counts only ever describe cards on the page', () => {
    const gone = cards[0]!;
    const fresh = { ...clone(cards[1]!), id: 'new-1' };
    const r = reconcile(render(cards), [...clone(cards).filter((c) => c.id !== gone.id), fresh]);
    expect([r.withdrawn, r.added]).toEqual([[gone.id], ['new-1']]);
    const onPage = new Set(cards.map((c) => c.id));
    const result = applyFilters(r.usable, EMPTY_FILTER);
    expect(result.matches.every((c) => onPage.has(c.id))).toBe(true);
    expect(result.matches.length + 1).toBe(cards.length); // exactly the one withdrawn place is missing
  });

  it('changed evidence is detected by revision (a new observation was approved between requests)', () => {
    const before = cardFrom([obs({ r: { sound_level: 2 } })]);
    const after = cardFrom([obs({ r: { sound_level: 2 } }), obs({ r: { sound_level: 5 }, time_band: 'late' })]);
    expect(validateLocationsPayload(payload([after])).ok).toBe(true); // still a valid read model
    const r = reconcile(render([before]), clone([after]));
    expect(r.changed).toEqual([after.id]);
    expect(r.inSync).toBe(false);
    expect(r.usable).toHaveLength(1); // still usable: the fresh data is what gets evaluated and shown
    expect(reconcile(render([before]), clone([before])).inSync).toBe(true);
  });

  it('a card rendered without a revision is treated as changed (safe default)', () => {
    const r = reconcile(cards.map((c) => ({ id: c.id, rev: '' })), clone(cards));
    expect(r.changed).toHaveLength(cards.length);
  });

  it('cardRevision is deterministic, order-of-keys sensitive only through content, and sensitive to any change', () => {
    expect(cardRevision(cards[0])).toBe(cardRevision(clone(cards[0])));
    expect(cardRevision(cards[0])).toMatch(/^[0-9a-f]{8}$/);
    const edited = clone(cards[0]!);
    edited.refuge_status = edited.refuge_status === 'present' ? 'absent' : 'present';
    expect(cardRevision(edited)).not.toBe(cardRevision(cards[0]));
    expect(new Set(cards.map(cardRevision)).size).toBe(cards.length); // no accidental collisions among the fixtures
  });
});
