// Covers: SM-001 (the evidence a card displays is the evidence the filter evaluated; official and community evidence are
// never blended or shown under each other's label), D03 (no blending), D06/D07 (source and time-band selection), and the
// owner-approved card contents (Sound, Lighting, Crowds in a fixed order; one source line; a contextual note only from
// recorded evidence; quiet space only where known; unknown is never shown as absence).
import { describe, expect, it } from 'vitest';
import { cardEvidenceView, DEFAULT_CHOICE } from '../../packages/shared/src/card-view.ts';
import type { CardEvidenceChoice } from '../../packages/shared/src/card-view.ts';
import { EMPTY_FILTER, evaluateCard } from '../../packages/shared/src/filtering.ts';
import type { FilterState, FilterTime } from '../../packages/shared/src/filtering.ts';
import { RATING_VALUES, TIME_BANDS } from '../../packages/shared/src/framework.ts';
import { bucketOf } from '../../packages/shared/src/plain.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards, byKey } = fixtureCards();
const hall = byKey['hall']!; // official: loud; community: quiet at other times
const soundLine = (c: Parameters<typeof cardEvidenceView>[0], choice: CardEvidenceChoice) => cardEvidenceView(c, choice).lines.find((l) => l.id === 'sound_level')!;

describe('SM-001: conflicting official and community observations', () => {
  it('the fixture really conflicts (official says loud, community says quiet)', () => {
    expect(hall.verification).toBe('official');
    expect(hall.official.overall.sound_level.mask).toBe(0b01000);
    expect(hall.community.overall.sound_level.mask).toBe(0b00011);
  });

  it('the general summary of a verified place is the official evidence, labelled as such, and is not marked as filtered', () => {
    const v = cardEvidenceView(hall, DEFAULT_CHOICE);
    expect(v.source).toBe('official');
    expect(v.filtered).toBe(false);
    expect(v.basis).toBe('Based on 2 visits by our team');
    expect(v.lines.map((l) => l.text)).toEqual(['Recorded as loud', 'Recorded as bright', 'Recorded as busy']);
  });

  it('choosing community shows the community words under a community label, never the official ones', () => {
    const v = cardEvidenceView(hall, { source: 'community', time: null });
    expect(v.source).toBe('community');
    expect(v.filtered).toBe(true);
    expect(v.basis).toBe('Showing visitor reports (2)');
    expect(v.basis).not.toMatch(/team|official/i);
    expect(soundLine(hall, { source: 'community', time: null }).text).toBe('Reported as quiet');
  });

  it('choosing official explicitly on a verified place equals the general summary and is not flagged', () => {
    const v = cardEvidenceView(hall, { source: 'official', time: null });
    expect(v.filtered).toBe(false);
    expect(v.lines).toEqual(cardEvidenceView(hall, DEFAULT_CHOICE).lines);
  });

  it('a time of day shows that time only, from the chosen source, and says so', () => {
    const official = cardEvidenceView(hall, { source: 'auto', time: 'morning' });
    expect(official.filtered).toBe(true);
    expect(official.band).toBe('morning');
    expect(official.basis).toBe("Showing our team's visits (1), morning only");
    expect(official.lines[0]!.text).toBe('Recorded as loud');
    const community = cardEvidenceView(hall, { source: 'community', time: 'morning' });
    expect(community.basis).toBe('Showing visitor reports (1), morning only');
    expect(community.lines[0]!.text).toBe('Reported as quiet');
  });

  it('a time of day with no visits says so instead of borrowing another time or source', () => {
    const v = cardEvidenceView(hall, { source: 'auto', time: 'late' });
    expect(v.observations).toBe(0);
    expect(v.basis).toBe('No visits by our team for the late evening yet');
    expect(v.lines.every((l) => !l.known)).toBe(true);
  });

  it('INVARIANT: whenever a place matches a sensory filter, the words it shows are exactly the band the visitor allowed', () => {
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
            const line = soundLine(card, { source, time });
            expect(line.known, `${card.name} ${source} ${time} sound=${r}`).toBe(true);
            expect(line.varies).toBe(false);
            expect(line.bucket).toBe(bucketOf(r));
          }
        }
      }
    }
    expect(matches).toBeGreaterThan(20);
  });

  it('REGRESSION: the pre-fix behaviour (always the automatic summary) would have contradicted the match', () => {
    const f: FilterState = { ...EMPTY_FILTER, ratings: { sound_level: [1, 2] }, source: 'community' };
    expect(evaluateCard(hall, f)).toBe('match');
    expect(soundLine(hall, DEFAULT_CHOICE).bucket).toBe('high');
    expect(soundLine(hall, { source: f.source, time: f.time }).bucket).toBe('low');
  });
});

describe('card contents (owner decision 1 Dec 2026)', () => {
  it('always shows Sound, Lighting and Crowds, in that order, even when nothing is known', () => {
    for (const card of cards) expect(cardEvidenceView(card, DEFAULT_CHOICE).lines.map((l) => l.id)).toEqual(['sound_level', 'lighting_level', 'crowd_level']);
  });
  it('a place with no data says it plainly, not as absence or as good news', () => {
    const v = cardEvidenceView(cardFrom([]), DEFAULT_CHOICE);
    expect(v.basis).toBe('Not yet assessed');
    expect(v.assessed).toBe(false); // so the three "No ... information yet" lines fold away on the card
    expect(v.lines.map((l) => l.text)).toEqual(['No sound information yet', 'No light information yet', 'No crowd information yet']);
    expect(v.note).toBeNull();
    expect(v.refuge).toBeNull(); // unknown quiet space is omitted, never "No quiet space"
  });
  it('adds at most one contextual note, from recorded evidence, most significant first', () => {
    expect(cardEvidenceView(hall, DEFAULT_CHOICE).note).toEqual({ icon: 'audio-waveform', text: 'Unpredictable sounds recorded' });
    const smell = cardEvidenceView(cardFrom([obs({ r: { smell: 5 } })]), DEFAULT_CHOICE).note;
    expect(smell).toEqual({ icon: 'wind', text: 'Strong smells reported' });
    expect(cardEvidenceView(byKey['library']!, DEFAULT_CHOICE).note).toBeNull();
  });
  it('shows the quiet space only where it is known', () => {
    expect(cardEvidenceView({ ...hall, refuge_status: 'present' }, DEFAULT_CHOICE).refuge).toBe('Quiet space available');
    expect(cardEvidenceView({ ...hall, refuge_status: 'absent' }, DEFAULT_CHOICE).refuge).toBe('No quiet space');
    expect(cardEvidenceView({ ...hall, refuge_status: 'unknown' }, DEFAULT_CHOICE).refuge).toBeNull();
  });
  it('never mixes sources: the words come from exactly the selected evidence set', () => {
    for (const card of cards) {
      for (const source of ['official', 'community'] as const) {
        const v = cardEvidenceView(card, { source, time: null });
        const n = (source === 'official' ? card.official : card.community).total_observations;
        expect(v.observations).toBe(n);
        expect(v.lines.every((l) => (n === 0 ? !l.known : l.known || l.text.startsWith('No ')))).toBe(true);
      }
    }
  });
});
