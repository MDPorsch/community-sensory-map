// Covers: SM-001 (the evidence a card displays is the evidence the filter evaluated; official and community evidence are
// never blended or shown under each other's label), D03 (no blending), D06/D07 (source and time-band selection).
import { describe, expect, it } from 'vitest';
import { selectEvidence } from '../../packages/shared/src/aggregation.ts';
import { CARD_DIMENSIONS, cardEvidenceView, DEFAULT_CHOICE } from '../../packages/shared/src/card-view.ts';
import type { CardEvidenceChoice } from '../../packages/shared/src/card-view.ts';
import { evaluateCard, EMPTY_FILTER } from '../../packages/shared/src/filtering.ts';
import type { FilterState, FilterTime } from '../../packages/shared/src/filtering.ts';
import { RATING_VALUES, TIME_BANDS } from '../../packages/shared/src/framework.ts';
import { categoryDefinition, describeDimension, describeMask } from '../../packages/shared/src/present.ts';
import { locationCard } from '../../apps/public/src/templates/explore.ts';
import { cardRevision } from '../../packages/shared/src/snapshot.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards, byKey } = fixtureCards();
const hall = byKey['hall']!; // official: loud (4); community: quiet (1 to 2), at other times
const sound = categoryDefinition('sound_level');
const soundText = (c: Parameters<typeof cardEvidenceView>[0], choice: CardEvidenceChoice) => cardEvidenceView(c, choice).dimensions.find((d) => d.id === 'sound_level')!.text;

describe('SM-001: conflicting official and community observations', () => {
  it('the fixture really conflicts (official says loud, community says quiet)', () => {
    expect(hall.verification).toBe('official');
    expect(hall.official.overall.sound_level.mask).toBe(0b01000); // only 4
    expect(hall.community.overall.sound_level.mask).toBe(0b00011); // 1 and 2
  });

  it('the general summary of a verified place is the official evidence, labelled as such, and is not marked as filtered', () => {
    const v = cardEvidenceView(hall, DEFAULT_CHOICE);
    expect(v.source).toBe('official');
    expect(v.filtered).toBe(false);
    expect(v.basis).toMatch(/^Official assessment: 2 visits\./);
    expect(v.dimensions.find((d) => d.id === 'sound_level')!.text).toBe(describeDimension(sound, hall.official.overall.sound_level));
  });

  it('choosing community shows the community values under a community label, never the official ones', () => {
    const v = cardEvidenceView(hall, { source: 'community', time: null });
    expect(v.source).toBe('community');
    expect(v.filtered).toBe(true);
    expect(v.basis).toMatch(/^Showing community contributions: 2 contributions\./);
    expect(v.basis).not.toMatch(/official/i);
    const text = soundText(hall, { source: 'community', time: null });
    expect(text).toBe(describeDimension(sound, hall.community.overall.sound_level));
    expect(text).toContain('1 to 2 of 5');
    expect(text).not.toContain('4 of 5');
  });

  it('choosing official explicitly on a verified place equals the general summary and is not flagged', () => {
    const v = cardEvidenceView(hall, { source: 'official', time: null });
    expect(v.filtered).toBe(false);
    expect(v.dimensions).toEqual(cardEvidenceView(hall, DEFAULT_CHOICE).dimensions);
  });

  it('a time of day shows that time only, from the chosen source, and says so', () => {
    const official = cardEvidenceView(hall, { source: 'auto', time: 'morning' });
    expect(official.filtered).toBe(true);
    expect(official.band).toBe('morning');
    expect(official.basis).toMatch(/^Showing official assessments from morning \(before 11:00\) visits: 1 visit\./);
    expect(soundText(hall, { source: 'auto', time: 'morning' })).toBe(describeMask(sound, hall.official.bands.morning.dimensions.sound_level.mask));
    expect(soundText(hall, { source: 'auto', time: 'morning' })).toContain('(4 of 5)');
    const community = cardEvidenceView(hall, { source: 'community', time: 'morning' });
    expect(community.basis).toMatch(/^Showing community contributions from morning/);
    expect(soundText(hall, { source: 'community', time: 'morning' })).toContain('(1 of 5)');
  });

  it('a time of day with no visits says there are none instead of borrowing another time or source', () => {
    const v = cardEvidenceView(hall, { source: 'auto', time: 'late' });
    expect(v.observations).toBe(0);
    expect(v.basis).toBe('No official assessments from late (20:00 or later) visits for these choices.');
    expect(v.dimensions.every((d) => d.text === 'Not yet assessed')).toBe(true);
  });

  it('a place with no data says so in the general view', () => {
    const none = cardFrom([]);
    expect(cardEvidenceView(none, DEFAULT_CHOICE).basis).toBe('No sensory observations yet.');
  });

  it('INVARIANT: whenever a place matches a sensory filter, the values it displays are only values the visitor allowed', () => {
    const sources = ['auto', 'official', 'community'] as const;
    const times: (FilterTime | null)[] = [null, ...TIME_BANDS.filter((b): b is FilterTime => b !== 'unknown')];
    let matches = 0;
    for (const card of cards) {
      for (const source of sources) {
        for (const time of times) {
          for (const r of RATING_VALUES) {
            const f: FilterState = { ...EMPTY_FILTER, ratings: { sound_level: [r] }, source, time };
            if (evaluateCard(card, f) !== 'match') continue;
            matches++;
            const text = soundText(card, { source, time });
            expect(text, `${card.name} ${source} ${time} sound=${r}`).toContain(`(${r} of 5)`);
          }
        }
      }
    }
    expect(matches).toBeGreaterThan(20); // the invariant was exercised, not vacuous
  });

  it('REGRESSION: the pre-fix behaviour (always the automatic summary) would have contradicted the match', () => {
    const f: FilterState = { ...EMPTY_FILTER, ratings: { sound_level: [1, 2] }, source: 'community' };
    expect(evaluateCard(hall, f)).toBe('match'); // matched on community evidence...
    const preFix = soundText(hall, DEFAULT_CHOICE); // ...while the old card still showed the official summary
    expect(preFix).toContain('4 of 5');
    const fixed = soundText(hall, { source: f.source, time: f.time });
    expect(fixed).not.toContain('4 of 5');
  });

  it('never mixes sources: every displayed line is derived from exactly the selected evidence set', () => {
    for (const card of cards) {
      for (const source of ['official', 'community'] as const) {
        const { evidence } = selectEvidence(card, source);
        const v = cardEvidenceView(card, { source, time: null });
        for (const id of CARD_DIMENSIONS) {
          expect(v.dimensions.find((d) => d.id === id)!.text).toBe(describeDimension(categoryDefinition(id), evidence.overall[id]));
        }
        expect(v.observations).toBe(evidence.total_observations);
      }
    }
  });
});

describe('describeMask', () => {
  it('describes a single value, a range, an empty set, and partial rating', () => {
    expect(describeMask(sound, 0b00001)).toMatch(/\(1 of 5\)$/);
    expect(describeMask(sound, 0b10001)).toMatch(/\(1 to 5 of 5\)$/);
    expect(describeMask(sound, 0)).toBe('Not yet assessed');
    expect(describeMask(sound, 0b00100, 2)).toContain('not every visit rated this');
  });
});

describe('server-rendered card carries the same view and the hooks the enhancement relies on', () => {
  it('renders the default view, the revision and the evidence attributes', () => {
    const html = String(locationCard(hall));
    const v = cardEvidenceView(hall, DEFAULT_CHOICE);
    expect(html).toContain(`data-rev="${cardRevision(hall)}"`);
    expect(html).toContain('data-source="official"');
    expect(html).toContain('data-filtered="false"');
    expect(html).toContain(`data-role="basis">${v.basis}</p>`);
    for (const d of v.dimensions) expect(html).toContain(`data-dim="${d.id}">${d.text}</dd>`);
  });
  it('hides the description list (but keeps the hooks) when there is nothing to describe', () => {
    const html = String(locationCard(cardFrom([])));
    expect(html).toContain('data-role="dimensions" hidden');
    expect(html).toContain('No sensory observations yet.');
  });
  it('an observation set that only has community data renders a community card', () => {
    const html = String(locationCard(cardFrom([obs({ r: { sound_level: 2 } })])));
    expect(html).toContain('data-source="community"');
  });
});
