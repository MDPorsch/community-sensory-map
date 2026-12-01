// Covers: Product Direction v2 language rules with the owner's approved wording (spec/07 PD-14, PD-15): literal words, no
// numbers; one source at a time; few observations never read as a guaranteed condition; unknown is never absence or good
// news; significant characteristics are surfaced from recorded evidence.
import { describe, expect, it } from 'vitest';
import {
  CARD_PLAIN_IDS, PLAIN_IDS, basisText, bucketOf, chooseEvidence, describeMask, leadSentence, noteText, plainLines, refugeLine, significantNotes, toneFor,
} from '../../packages/shared/src/plain.ts';
import type { EvidenceChoice } from '../../packages/shared/src/plain.ts';
import { cardFrom, fixtureCards, obs } from './helpers.ts';

const { cards, byKey } = fixtureCards();
const many = (sound: number, n: number, source: 'community' | 'official' = 'community') =>
  Array.from({ length: n }, () => obs({ source, r: { sound_level: sound as 1 } }));
const auto: EvidenceChoice = { source: 'auto', time: null };
const lines = (card: Parameters<typeof chooseEvidence>[0], ids = CARD_PLAIN_IDS, choice: EvidenceChoice = auto) => plainLines(chooseEvidence(card, choice), ids);
const mask = (...ratings: number[]) => ratings.reduce((m, r) => m | (1 << (r - 1)), 0);

describe('tone: how much we know decides the verb', () => {
  it('official is "recorded", five or more visitor reports are "often reported", fewer are "reported"', () => {
    expect(toneFor('official', 1)).toBe('recorded');
    expect(toneFor('community', 4)).toBe('reported');
    expect(toneFor('community', 5)).toBe('often');
    expect(toneFor('community', 60)).toBe('often');
  });
});

describe('the owner-approved wording', () => {
  it('uses quiet, loud, moderate brightness and visual activity (not hushed, lively, even lighting)', () => {
    expect(describeMask('sound_level', mask(1), 'recorded').text).toBe('Recorded as quiet');
    expect(describeMask('sound_level', mask(2), 'recorded').text).toBe('Recorded as quiet');
    expect(describeMask('sound_level', mask(3), 'recorded').text).toBe('Recorded as moderate in volume');
    expect(describeMask('sound_level', mask(4), 'recorded').text).toBe('Recorded as loud');
    expect(describeMask('lighting_level', mask(3), 'recorded').text).toBe('Recorded as moderate in brightness');
    expect(describeMask('visual_stimulation', mask(1), 'recorded').label).toBe('Visual activity');
    for (const id of PLAIN_IDS) for (const t of ['recorded', 'often', 'reported'] as const) for (const m of [1, 2, 4, 8, 16]) {
      expect(describeMask(id, m, t).text).not.toMatch(/hushed|lively|even light|what there is to see|seemed|assessed as|usually/i);
    }
  });
  it('says "Reported as", "Often reported as" and "Recorded as" for the three levels of evidence', () => {
    expect(describeMask('sound_level', mask(1), 'reported').text).toBe('Reported as quiet');
    expect(describeMask('sound_level', mask(1), 'often').text).toBe('Often reported as quiet');
    expect(describeMask('sound_level', mask(1), 'recorded').text).toBe('Recorded as quiet');
  });
  it('FEW observations are tentative and never read as a guarantee; many are "often", still not "always"', () => {
    const few = lines(cardFrom(many(1, 3)), ['sound_level'])[0]!;
    expect(few.text).toBe('Reported as quiet');
    expect(few.tentative).toBe(true);
    const lots = lines(cardFrom(many(1, 7)), ['sound_level'])[0]!;
    expect(lots.text).toBe('Often reported as quiet');
    expect(lots.tentative).toBe(false);
  });
});

describe('ranges, variation and unknown', () => {
  it('says it varies when the recorded range spans bands, instead of choosing a side', () => {
    expect(describeMask('sound_level', mask(1, 5), 'recorded')).toMatchObject({ text: 'Sound varies', varies: true, bucket: null });
    expect(describeMask('sound_level', mask(2, 3), 'recorded').varies).toBe(true); // straddles quiet and moderate
    expect(describeMask('sound_level', mask(1, 2), 'recorded')).toMatchObject({ varies: false, bucket: 'low' });
    expect(describeMask('sound_level', mask(4, 5), 'recorded')).toMatchObject({ varies: false, bucket: 'high' });
  });
  it('describes a kind of lighting literally, and varies when the kinds differ', () => {
    expect(describeMask('lighting_quality', mask(5), 'recorded').text).toBe('Recorded as flickering or glaring light');
    expect(describeMask('lighting_quality', mask(1), 'reported').text).toBe('Reported as natural daylight');
    expect(describeMask('lighting_quality', mask(1, 4), 'recorded').text).toBe('Light quality varies');
  });
  it('UNKNOWN is stated as unknown: never absence, never good news, never a number', () => {
    const none = describeMask('sound_level', 0, 'recorded');
    expect(none).toMatchObject({ known: false, text: 'No sound information yet', tone: null, bucket: null });
    const card = lines(cardFrom([obs({ r: { sound_level: 2 } })]));
    expect(card.map((l) => [l.id, l.known])).toEqual([['sound_level', true], ['lighting_level', false], ['crowd_level', false]]);
    expect(card[1]!.text).toBe('No light information yet');
    const empty = lines(cardFrom([]));
    expect(empty.every((l) => !l.known && /^No .* information yet$/.test(l.text))).toBe(true);
  });
  it('always returns the three card characteristics in the same order', () => {
    for (const card of cards) expect(lines(card).map((l) => l.id)).toEqual(['sound_level', 'lighting_level', 'crowd_level']);
  });
});

describe('one source at a time', () => {
  it('describes official evidence as recorded, community as reported, never blended', () => {
    const hall = byKey['hall']!;
    expect(lines(hall, ['sound_level'])[0]!.text).toBe('Recorded as loud');
    expect(lines(hall, ['sound_level'], { source: 'community', time: null })[0]!.text).toBe('Reported as quiet');
    expect(chooseEvidence(hall, auto).source).toBe('official');
  });
  it('shows community evidence for an official place whose official visits are out of date, and says so', () => {
    const park = byKey['park']!;
    const ev = chooseEvidence(park, auto);
    expect(ev.source).toBe('community');
    expect(basisText(ev.source, ev.observations)).toMatch(/visitor report/);
  });
  it('restricts to one time of day and tones by that time of day\'s own count', () => {
    const hall = byKey['hall']!;
    const morning = chooseEvidence(hall, { source: 'auto', time: 'morning' });
    expect(morning.observations).toBe(1);
    expect(plainLines(morning, ['sound_level'])[0]!.text).toBe('Recorded as loud');
    const late = chooseEvidence(hall, { source: 'auto', time: 'late' });
    expect(late.observations).toBe(0);
    expect(plainLines(late, ['sound_level'])[0]!.known).toBe(false);
  });
});

describe('basis line, quiet space and lead', () => {
  it('names the source and the number, and never blends them', () => {
    expect(basisText('official', 2)).toBe('Based on 2 visits by our team');
    expect(basisText('official', 1)).toBe('Based on 1 visit by our team');
    expect(basisText('community', 1)).toBe('Based on 1 visitor report');
    expect(basisText('community', 3, 'morning')).toBe('Based on 3 visitor reports, morning only');
    expect(basisText('community', 0)).toBe('No information yet');
  });
  it('shows the quiet space only where it is known', () => {
    expect(refugeLine({ refuge_status: 'present' })).toBe('Quiet space available');
    expect(refugeLine({ refuge_status: 'absent' })).toBe('No quiet space');
    expect(refugeLine({ refuge_status: 'unknown' })).toBeNull();
  });
  it('builds a hedged lead from the known lines only', () => {
    const official = leadSentence(lines(byKey['library']!), 'official');
    expect(official).toBe('Sound varies. Light recorded as moderate in brightness. Crowds vary.');
    expect(leadSentence(lines(cardFrom(many(1, 2)), ['sound_level', 'lighting_level']), 'community')).toBe('Sound reported as quiet. This is what visitors have told us, so it may vary.');
    expect(leadSentence(lines(cardFrom([])), 'community')).toBe('There is not enough information about this place yet.');
  });
});

describe('significant characteristics are discoverable without reading a rating', () => {
  const note = (card: Parameters<typeof chooseEvidence>[0]) => significantNotes(chooseEvidence(card, auto));
  it('surfaces unpredictable sounds, flickering or glaring light, strong smells and difficulty leaving from recorded values', () => {
    expect(note(byKey['hall']!).map((n) => n.what)).toEqual(['Unpredictable sounds', 'Can be hard to leave']);
    const flicker = cardFrom([obs({ r: { lighting_quality: 5 } })]);
    expect(note(flicker).map((n) => n.what)).toEqual(['Flickering or glaring light']);
    expect(note(cardFrom([obs({ r: { smell: 4 } })])).map((n) => n.what)).toEqual(['Strong smells']);
    expect(note(cardFrom([obs({ r: { sound_predictability: 4 } })])).map((n) => n.what)).toEqual(['Unpredictable sounds']);
  });
  it('words the note by how it was gathered (recorded or reported)', () => {
    const n = note(cardFrom([obs({ r: { smell: 5 } })]))[0]!;
    expect(noteText(n, 'official')).toBe('Strong smells recorded');
    expect(noteText(n, 'community')).toBe('Strong smells reported');
  });
  it('says nothing when nothing significant was recorded, and a single high smell is enough (one visit counts)', () => {
    expect(note(byKey['library']!)).toEqual([]);
    expect(note(cardFrom([obs({ r: { smell: 4 } }), obs({ r: { smell: 1 } }), obs({ r: { smell: 1 } })])).map((n) => n.what)).toEqual(['Strong smells']);
  });
});

describe('INVARIANTS over every fixture place, source and time of day', () => {
  it('words only: no digits, no "of 5", no absolutes; one source; at most three card lines', () => {
    for (const card of cards) {
      for (const source of ['auto', 'official', 'community'] as const) {
        for (const time of [null, 'morning', 'midday', 'afternoon', 'evening', 'late'] as const) {
          const ev = chooseEvidence(card, { source, time });
          for (const l of plainLines(ev, PLAIN_IDS)) {
            expect(l.text, `${card.name} ${source} ${time} ${l.id}`).not.toMatch(/\d|always|guarantee|never|definitely|will be/i);
            expect(l.known || l.text.startsWith('No ')).toBe(true);
          }
          expect(plainLines(ev, CARD_PLAIN_IDS)).toHaveLength(3);
          expect(bucketOf(1)).toBe('low');
        }
      }
    }
  });
});
