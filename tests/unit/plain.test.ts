// Covers: Product Direction v2 language rules (spec/07 PD-14, PD-15): descriptive words never numbers; one source at a
// time; limited evidence is never worded as a guaranteed condition; unassessed dimensions invent nothing.
import { describe, expect, it } from 'vitest';
import { CARD_PLAIN_IDS, PLAIN_IDS, leadSentence, plainView, refugeLine, toneFor } from '../../packages/shared/src/plain.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards, byKey } = fixtureCards();
const many = (sound: number, n: number, source: 'community' | 'official' = 'community') =>
  Array.from({ length: n }, () => obs({ source, r: { sound_level: sound as 1 } }));

describe('tone: how much we know decides the verb', () => {
  it('official assessments are "assessed", five or more reports are "usually", fewer are "seemed"', () => {
    expect(toneFor('official', 1)).toBe('assessed');
    expect(toneFor('community', 4)).toBe('seemed');
    expect(toneFor('community', 5)).toBe('usually');
    expect(toneFor('community', 60)).toBe('usually');
  });
});

describe('plain lines', () => {
  it('describes one source with a matching tone and basis line', () => {
    const library = plainView(byKey['library']!, CARD_PLAIN_IDS);
    expect(library.source).toBe('official');
    expect(library.basis).toBe('Based on 2 visits by our team');
    expect(library.lines.every((l) => l.tone === 'assessed' && (l.varies || /^Assessed as /.test(l.text)))).toBe(true);
    const station = plainView(byKey['station']!, CARD_PLAIN_IDS);
    expect(station.source).toBe('community');
    expect(station.lines.every((l) => l.tone === 'usually')).toBe(true);
    expect(station.basis).toMatch(/^Based on \d+ visitor reports$/);
  });

  it('LIMITED evidence is tentative ("Seemed ..."), never "Usually" or a guarantee', () => {
    const view = plainView(cardFrom(many(1, 3)), ['sound_level']);
    expect(view.lines[0]!.text).toBe('Seemed quiet');
    expect(view.lines[0]!.tentative).toBe(true);
    expect(view.basis).toBe('Based on 3 visitor reports');
    const firm = plainView(cardFrom(many(1, 7)), ['sound_level']);
    expect(firm.lines[0]!.text).toBe('Usually quiet');
    expect(firm.lines[0]!.tentative).toBe(false);
  });

  it('says "varies" when the evidence spans levels or straddles two bands, instead of picking a side', () => {
    const spread = plainView(cardFrom([...many(1, 3), ...many(5, 3)]), ['sound_level']);
    expect(spread.lines[0]!.text).toBe('Sound varies');
    expect(spread.lines[0]!.varies).toBe(true);
    const straddle = plainView(cardFrom([...many(2, 3), ...many(3, 3)]), ['sound_level']); // medians 2 and 3: different bands
    expect(straddle.lines[0]!.varies).toBe(true);
    expect(plainView(byKey['museum']!, ['sound_level']).lines[0]!.text).toBe('Sound varies'); // the fixture with extreme conflict
  });

  it('never invents a line: an unassessed dimension and a place with no data produce nothing', () => {
    expect(plainView(cardFrom([obs({ r: { sound_level: 2 } })]), CARD_PLAIN_IDS).lines.map((l) => l.id)).toEqual(['sound_level']);
    const none = plainView(cardFrom([]), CARD_PLAIN_IDS);
    expect(none.lines).toEqual([]);
    expect(none.basis).toBe('No information yet');
    expect(leadSentence(none)).toBe('There is not enough information about this place yet.');
  });

  it('INVARIANT over every fixture place and every characteristic: words only, at most three on a card, one source', () => {
    for (const card of cards) {
      for (const pref of ['auto', 'official', 'community'] as const) {
        const view = plainView(card, PLAIN_IDS, pref);
        for (const l of view.lines) {
          expect(l.text, `${card.name} ${l.id}`).not.toMatch(/\d/); // no numbers, no "of 5"
          expect(l.text).not.toMatch(/always|guarantee|never|definitely|will be/i);
          expect(l.text.length).toBeGreaterThan(5);
        }
        expect(plainView(card, CARD_PLAIN_IDS, pref).lines.length).toBeLessThanOrEqual(3);
        expect(view.basis).not.toMatch(/\d{3,}/);
      }
    }
  });

  it('the official place that is out of date shows community evidence, not stale official evidence, and says so', () => {
    const park = plainView(byKey['park']!, CARD_PLAIN_IDS);
    expect(park.source).toBe('community');
    expect(park.basis).toMatch(/visitor report/);
  });

  it('keeps conflicting official and community evidence apart (the loud market hall is not made quiet by visitors)', () => {
    const hall = byKey['hall']!;
    expect(plainView(hall, ['sound_level']).lines[0]!.text).toBe('Assessed as loud');
    expect(plainView(hall, ['sound_level'], 'community').lines[0]!.text).toBe('Seemed quiet');
  });
});

describe('refuge line and lead sentence', () => {
  it('shows the quiet space only where it is known', () => {
    expect(refugeLine({ refuge_status: 'present' })).toBe('Quiet space available');
    expect(refugeLine({ refuge_status: 'absent' })).toBe('No quiet space');
    expect(refugeLine({ refuge_status: 'unknown' })).toBeNull();
  });
  it('builds a hedged lead sentence from the same lines', () => {
    const official = leadSentence(plainView(byKey['library']!, CARD_PLAIN_IDS));
    expect(official).toBe('Sound varies. Assessed as evenly lit. Crowds vary.');
    const community = leadSentence(plainView(cardFrom(many(1, 2)), ['sound_level']));
    expect(community).toBe('Seemed quiet. This is what visitors have told us, so it may vary.');
  });
});
