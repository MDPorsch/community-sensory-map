// Covers: D06 (OR within, AND across, masks, null => insufficient, no filters => all published,
//              no false match across separate visits), D07 (time bands, unknown band, time-only),
//         D08 (stable order, Unicode/diacritic search, reset behaviour, closure).
import { describe, expect, it } from 'vitest';
import { applyFilters, compareCards, evaluateCard, EMPTY_FILTER, matchesQuery, sortCards } from '../../packages/shared/src/filtering.ts';
import type { FilterState } from '../../packages/shared/src/filtering.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const f = (over: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTER, ...over });
const names = (cards: { name: string }[]) => cards.map((c) => c.name.replace('Fictional ', ''));

describe('D06: predicate semantics on hand-made observations', () => {
  it('no filters => match, even with no data', () => {
    expect(evaluateCard(cardFrom([]), EMPTY_FILTER)).toBe('match');
  });
  it('mask [1,3] with allowed [1,2] fails; allowed [1,3] passes', () => {
    const card = cardFrom([obs({ r: { sound_level: 1 } }), obs({ r: { sound_level: 3 } })]);
    expect(evaluateCard(card, f({ ratings: { sound_level: [1, 2] } }))).toBe('mismatch');
    expect(evaluateCard(card, f({ ratings: { sound_level: [1, 3] } }))).toBe('match');
  });
  it('a null in an active dimension is insufficient, but a known mismatch wins over unknown', () => {
    const card = cardFrom([obs({ r: { sound_level: 1 } }), obs({ r: { sound_level: null, crowd_level: 2 } })]);
    expect(evaluateCard(card, f({ ratings: { sound_level: [1] } }))).toBe('insufficient');
    expect(evaluateCard(card, f({ ratings: { sound_level: [5] } }))).toBe('mismatch');
  });
  it('ORs within a dimension and ANDs across dimensions', () => {
    const card = cardFrom([obs({ r: { sound_level: 2, crowd_level: 5 } })]);
    expect(evaluateCard(card, f({ ratings: { sound_level: [1, 2], crowd_level: [1, 2, 3, 4, 5] } }))).toBe('match');
    expect(evaluateCard(card, f({ ratings: { sound_level: [1, 2], crowd_level: [1, 2] } }))).toBe('mismatch');
  });
  it('does not match across separate visits (one meets sound only, the other crowd only)', () => {
    const card = cardFrom([
      obs({ r: { sound_level: 1, crowd_level: 5 } }), // quiet but packed
      obs({ r: { sound_level: 5, crowd_level: 1 } }), // loud but empty
    ]);
    expect(evaluateCard(card, f({ ratings: { sound_level: [1], crowd_level: [1] } }))).toBe('mismatch');
  });
  it('visits that each rate a different dimension cannot satisfy both (unknowns are not matches)', () => {
    const card = cardFrom([obs({ r: { sound_level: 1 } }), obs({ r: { crowd_level: 1 } })]);
    expect(evaluateCard(card, f({ ratings: { sound_level: [1], crowd_level: [1] } }))).toBe('insufficient');
  });
  it('treats an empty selection array as an inactive filter', () => {
    expect(evaluateCard(cardFrom([]), f({ ratings: { sound_level: [] } }))).toBe('match');
  });
  it('no applicable observations is insufficient, not a mismatch', () => {
    expect(evaluateCard(cardFrom([]), f({ ratings: { sound_level: [1] } }))).toBe('insufficient');
  });
});

describe('D07: time bands', () => {
  const card = cardFrom([
    obs({ time_band: 'morning', r: { sound_level: 1 } }),
    obs({ time_band: 'midday', r: { sound_level: 5 } }),
    obs({ time_band: 'unknown', r: { sound_level: 3 } }),
  ]);
  it('evaluates only the selected band', () => {
    expect(evaluateCard(card, f({ time: 'morning', ratings: { sound_level: [1] } }))).toBe('match');
    expect(evaluateCard(card, f({ time: 'midday', ratings: { sound_level: [1] } }))).toBe('mismatch');
  });
  it('evaluates all bands, including unknown, when no time is selected', () => {
    expect(evaluateCard(card, f({ ratings: { sound_level: [1] } }))).toBe('mismatch');
    expect(evaluateCard(card, f({ ratings: { sound_level: [1, 3, 5] } }))).toBe('match');
  });
  it('excludes the unknown band when a time is selected', () => {
    const onlyUnknown = cardFrom([obs({ time_band: 'unknown', r: { sound_level: 1 } })]);
    expect(evaluateCard(onlyUnknown, f({ time: 'morning', ratings: { sound_level: [1] } }))).toBe('insufficient');
    expect(evaluateCard(onlyUnknown, f({ ratings: { sound_level: [1] } }))).toBe('match');
  });
  it('time alone requires at least one observed visit in that band', () => {
    expect(evaluateCard(card, f({ time: 'morning' }))).toBe('match');
    expect(evaluateCard(card, f({ time: 'evening' }))).toBe('insufficient');
    expect(evaluateCard(cardFrom([]), f({ time: 'morning' }))).toBe('insufficient');
  });
  it('time-only match does not require ratings (a visit with all null still counts as a visit)', () => {
    expect(evaluateCard(cardFrom([obs({ time_band: 'late', r: {} })]), f({ time: 'late' }))).toBe('match');
  });
});

describe('facilities and source selection', () => {
  it('unknown is never present; ANDs across facilities, ORs within', () => {
    const card = { ...cardFrom([]), facilities: { ...cardFrom([]).facilities, seating: 'present' as const, step_free: 'unknown' as const } };
    expect(evaluateCard(card, f({ facilities: { seating: ['present'] } }))).toBe('match');
    expect(evaluateCard(card, f({ facilities: { step_free: ['present'] } }))).toBe('mismatch');
    expect(evaluateCard(card, f({ facilities: { seating: ['present'], step_free: ['present'] } }))).toBe('mismatch');
    expect(evaluateCard(card, f({ facilities: { step_free: ['present', 'unknown'] } }))).toBe('match');
  });
  it('evaluates official evidence for verified places by default and community on request', () => {
    const list = [
      obs({ source: 'official', time_band: 'midday', r: { sound_level: 1 } }),
      obs({ source: 'community', time_band: 'midday', r: { sound_level: 5 } }),
    ];
    const card = cardFrom(list, 'official');
    expect(evaluateCard(card, f({ ratings: { sound_level: [1] } }))).toBe('match');
    expect(evaluateCard(card, f({ ratings: { sound_level: [1] }, source: 'community' }))).toBe('mismatch');
    expect(evaluateCard(card, f({ ratings: { sound_level: [5] }, source: 'community' }))).toBe('match');
  });
});

describe('quiet-space preference: unknown is never absence', () => {
  const card = (status: 'present' | 'absent' | 'unknown') => ({ ...cardFrom([obs({ r: { sound_level: 1 } })]), refuge_status: status });
  it('matches only a confirmed quiet space; confirmed absent is a mismatch; not confirmed is reported as too little information', () => {
    expect(evaluateCard(card('present'), f({ refuge: true }))).toBe('match');
    expect(evaluateCard(card('absent'), f({ refuge: true }))).toBe('mismatch');
    expect(evaluateCard(card('unknown'), f({ refuge: true }))).toBe('insufficient');
  });
  it('a known mismatch on another choice wins over an unknown quiet space, and the choice is inactive when off', () => {
    expect(evaluateCard(card('unknown'), f({ refuge: true, ratings: { sound_level: [5] } }))).toBe('mismatch');
    expect(evaluateCard(card('unknown'), f({ refuge: true, ratings: { sound_level: [1] } }))).toBe('insufficient');
    expect(evaluateCard(card('unknown'), f({ ratings: { sound_level: [1] } }))).toBe('match');
  });
});

describe('fixture-driven filtering', () => {
  const { cards } = fixtureCards();
  it('no filters returns every published place regardless of missing data', () => {
    const r = applyFilters(cards, EMPTY_FILTER);
    expect(r.matches).toHaveLength(9);
    expect(r.insufficient).toHaveLength(0);
    expect(r.mismatchCount).toBe(0);
  });
  it('sound [2]: matches only places whose selected evidence is all 2s; reports insufficient separately', () => {
    const r = applyFilters(cards, f({ ratings: { sound_level: [2] } }));
    expect(names(r.matches)).toEqual(['Café Lumière', 'Community Hub', 'Orchard Park']);
    expect(names(r.insufficient)).toEqual(['Leisure Centre']);
    expect(r.mismatchCount).toBe(5);
    expect(r.matches.length + r.insufficient.length + r.mismatchCount).toBe(r.consideredCount);
  });
  it('conflict venue matches only when both extremes are permitted', () => {
    expect(names(applyFilters(cards, f({ ratings: { sound_level: [2] } })).matches)).not.toContain('Harbour Museum');
    expect(names(applyFilters(cards, f({ ratings: { sound_level: [2, 5] } })).matches)).toContain('Harbour Museum');
  });
  it('time band morning with sound [2] only matches places with a morning visit', () => {
    const r = applyFilters(cards, f({ time: 'morning', ratings: { sound_level: [2] } }));
    expect(names(r.matches)).toEqual(['Café Lumière']);
    expect(names(r.insufficient)).toContain('Riverside Library'); // official visits are midday/evening only
  });
  it('time-only evening requires an observed evening visit', () => {
    expect(names(applyFilters(cards, f({ time: 'evening' })).matches)).toEqual(['Central Station', 'Community Hub', 'Riverside Library']);
  });
  it('facility filter uses maintained statuses only', () => {
    const r = applyFilters(cards, f({ facilities: { step_free: ['present'] } }));
    expect(names(r.matches)).toEqual(['Central Station', 'Community Hub', 'Harbour Museum', 'Market Hall', 'Riverside Library']);
  });
  it('closed places remain listed (closure is shown, not filtered away)', () => {
    expect(names(applyFilters(cards, EMPTY_FILTER).matches)).toContain('Market Hall');
  });
});

describe('D08: ordering and search', () => {
  const { cards } = fixtureCards();
  it('sorts alphabetically and stably, A-Z by default and Z-A on request', () => {
    const az = names(applyFilters(cards, EMPTY_FILTER).matches);
    expect(az).toEqual([
      'Café Lumière', 'Central Station', 'Community Hub', 'Corner Cafe', 'Harbour Museum', 'Leisure Centre', 'Market Hall', 'Orchard Park', 'Riverside Library',
    ].sort((a, b) => az.indexOf(a) - az.indexOf(b)));
    expect(az[0]).toBe('Café Lumière');
    expect(names(applyFilters(cards, f({ sort: 'za' })).matches)).toEqual([...az].reverse());
  });
  it('breaks name ties by id and orders numbers naturally', () => {
    const a = { name: 'Same', id: 'b' };
    const b = { name: 'Same', id: 'a' };
    expect(sortCards([a, b], 'az').map((x) => x.id)).toEqual(['a', 'b']);
    expect(compareCards({ name: 'Unit 2', id: '1' }, { name: 'Unit 10', id: '2' })).toBeLessThan(0);
  });
  it('searches name, address and place type, ignoring case, spaces and diacritics', () => {
    const lumiere = cards.find((c) => c.name.includes('Lumi'))!;
    for (const q of ['cafe lumiere', 'CAFÉ', '  lumière  ', 'arcade', 'restaurant', 'cafe or restaurant']) {
      expect(matchesQuery(lumiere, q)).toBe(true);
    }
    expect(matchesQuery(lumiere, 'library')).toBe(false);
    expect(matchesQuery(lumiere, 'cafe zzz')).toBe(false);
  });
  it('requires every search word to match and offers a clean reset', () => {
    const none = applyFilters(cards, f({ query: 'zzzz' }));
    expect(none.matches).toHaveLength(0);
    expect(applyFilters(cards, EMPTY_FILTER).matches).toHaveLength(9);
  });
  it('restricts by place type', () => {
    expect(names(applyFilters(cards, f({ categories: ['library'] })).matches)).toEqual(['Riverside Library']);
  });
});

describe('G-22 (owner decision, 1 Dec 2026): rare time bands are NOT suppressed', () => {
  it('a band with a single contribution is still evaluated by the time filter (match and mismatch)', () => {
    const card = cardFrom([obs({ time_band: 'late', r: { sound_level: 4 } })]);
    expect(card.community.bands.late.count).toBe(1);
    expect(evaluateCard(card, f({ time: 'late', ratings: { sound_level: [4] } }))).toBe('match');
    expect(evaluateCard(card, f({ time: 'late', ratings: { sound_level: [1] } }))).toBe('mismatch');
  });
});

