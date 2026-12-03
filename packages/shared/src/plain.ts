// Plain-language descriptions of a place (Product Direction v2, spec/07; wording approved in principle by the owner on
// 1 Dec 2026 and PROVISIONAL until reviewed with neurodivergent contributors).
//
// Everything is derived from the recorded VALUE RANGE of one evidence set (a bitmask of the values observed), never from
// scores, averages or counts of ratings. That keeps the server, the browser and the compact list payload in exact
// agreement and makes the wording as conservative as the filter: a range that spans bands is described as varying.
//  - Literal, neutral words; no number or "of 5" ever appears in them.
//  - The verb carries how much we know: "Recorded as" (our team's structured assessment), "Often reported as" (five or
//    more visitor reports), "Reported as" (fewer than five). Few observations never read as a guaranteed condition.
//  - Official and community evidence are never blended: every phrase comes from exactly one source.
//  - A dimension nobody has assessed says so ("No sound information yet"): unknown is never absence and never good news.
//  - Significant characteristics (unpredictable sounds, flickering or glaring light, strong smells, hard to leave) are
//    surfaced from the recorded evidence so nobody has to read a rating to find them.
import { evidenceVolume, selectEvidence } from './aggregation.ts';
import type { MaskCard, MaskEvidence, SourcePreference } from './aggregation.ts';
import { CATEGORY_IDS, RATING_VALUES, TIME_BAND_LABELS } from './framework.ts';
import type { CategoryId, FacilityStatus, Rating, Source, TimeBand } from './framework.ts';
import type { IconName } from './icons.ts';

export type Tone = 'recorded' | 'often' | 'reported';
export type Bucket = 'low' | 'mid' | 'high';

export interface PlainLine {
  id: CategoryId;
  icon: IconName;
  /** Short label, e.g. "Sound". */
  label: string;
  /** The phrase, e.g. "Recorded as quiet", "Sound varies" or "No sound information yet". */
  text: string;
  /** False when nothing has been recorded for this characteristic in the evidence shown. */
  known: boolean;
  tone: Tone | null;
  /** True when the evidence is limited, so the wording is tentative. */
  tentative: boolean;
  /** True when the recorded range spans more than one band. */
  varies: boolean;
  /** For the three-band characteristics: which band, when it does not vary. Used to prove a match is shown truthfully. */
  bucket: Bucket | null;
  /** The levels recorded, as a bitmask (bit r-1 for rating r): the five dots are drawn from this, never from an average. */
  mask: number;
  /** When the recorded levels differ, the range in words ("from quiet to loud"); otherwise null. */
  range: string | null;
}

interface Lexicon {
  icon: IconName;
  label: string;
  none: string;
  varies: string;
  /** Three-band adjective phrases (low = ratings 1-2, mid = 3, high = 4-5), used after the tone prefix. */
  adj?: Record<Bucket, string>;
  /** One phrase per rating, for characteristics that are a kind rather than an amount. */
  levels?: readonly [string, string, string, string, string];
}

const LEXICON: Record<CategoryId, Lexicon> = {
  sound_level: { icon: 'volume-2', label: 'Sound', none: 'No sound information yet', varies: 'Sound varies', adj: { low: 'quiet', mid: 'moderate in volume', high: 'loud' } },
  sound_predictability: { icon: 'audio-waveform', label: 'Sound pattern', none: 'No sound pattern information yet', varies: 'Sound pattern varies', adj: { low: 'predictable', mid: 'mixed in predictability', high: 'unpredictable' } },
  lighting_level: { icon: 'sun', label: 'Light', none: 'No light information yet', varies: 'Brightness varies', adj: { low: 'dim', mid: 'moderate in brightness', high: 'bright' } },
  lighting_quality: { icon: 'lightbulb', label: 'Light quality', none: 'No light quality information yet', varies: 'Light quality varies', levels: ['natural daylight', 'warm lighting', 'mixed lighting', 'cool white lighting', 'flickering or glaring light'] },
  crowd_level: { icon: 'users', label: 'Crowds', none: 'No crowd information yet', varies: 'Crowds vary', adj: { low: 'uncrowded', mid: 'moderately busy', high: 'busy' } },
  smell: { icon: 'wind', label: 'Smell', none: 'No smell information yet', varies: 'Smells vary', adj: { low: 'lightly scented', mid: 'noticeably scented', high: 'strongly scented' } },
  visual_stimulation: { icon: 'eye', label: 'Visual activity', none: 'No visual activity information yet', varies: 'Visual activity varies', adj: { low: 'calm to look at', mid: 'moderately busy to look at', high: 'visually busy' } },
  exit_refuge: { icon: 'door-open', label: 'Leaving', none: 'No information yet about leaving', varies: 'Ease of leaving varies', adj: { low: 'easy to leave', mid: 'slightly harder to leave', high: 'hard to leave quickly' } },
};

/** All eight characteristics, in framework order (the profile shows every one). */
export const PLAIN_IDS: readonly CategoryId[] = CATEGORY_IDS;
/** The three shown on every card, always in this order so cards can be compared at a glance. */
export const CARD_PLAIN_IDS: readonly CategoryId[] = ['sound_level', 'lighting_level', 'crowd_level'];

const PREFIX: Record<Tone, string> = { recorded: 'Recorded as ', often: 'Often reported as ', reported: 'Reported as ' };

export const bucketOf = (r: number): Bucket => (r <= 2 ? 'low' : r === 3 ? 'mid' : 'high');
export const ratingsInMask = (mask: number): Rating[] => RATING_VALUES.filter((r) => (mask & (1 << (r - 1))) !== 0);

export function toneFor(source: Source, observations: number): Tone {
  if (source === 'official') return 'recorded';
  return evidenceVolume(observations) === 'limited' ? 'reported' : 'often';
}

/** One characteristic, from the set of values recorded for it. */
export function describeMask(id: CategoryId, mask: number, tone: Tone): PlainLine {
  const lex = LEXICON[id];
  const values = ratingsInMask(mask);
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) {
    return { id, icon: lex.icon, label: lex.label, text: lex.none, known: false, tone: null, tentative: false, varies: false, bucket: null, mask: 0, range: null };
  }
  const base = { id, icon: lex.icon, label: lex.label, known: true, tone, tentative: tone === 'reported' };
  if (lex.levels) {
    if (first === last) return { ...base, text: `${PREFIX[tone]}${lex.levels[first - 1]}`, varies: false, bucket: null, mask, range: null };
    return { ...base, text: lex.varies, varies: true, bucket: null, mask, range: `from ${lex.levels[first - 1]} to ${lex.levels[last - 1]}` };
  }
  const adj = lex.adj as Record<Bucket, string>;
  const varies = last - first >= 2 || bucketOf(first) !== bucketOf(last);
  if (varies) return { ...base, text: lex.varies, varies: true, bucket: null, mask, range: `from ${adj[bucketOf(first)]} to ${adj[bucketOf(last)]}` };
  return { ...base, text: `${PREFIX[tone]}${adj[bucketOf(first)]}`, varies: false, bucket: bucketOf(first), mask, range: null };
}

export interface ChosenEvidence {
  source: Source;
  /** The single time of day described, or null for all recorded visits. */
  band: Exclude<TimeBand, 'unknown'> | null;
  /** Observations in the set (or in the time of day, when one is chosen). */
  observations: number;
  maskOf: (id: CategoryId) => number;
}

export interface EvidenceChoice {
  source: SourcePreference;
  time: Exclude<TimeBand, 'unknown'> | null;
}

/** Pick ONE evidence set (never blended) and, optionally, one time of day within it. */
export function chooseEvidence(card: MaskCard, choice: EvidenceChoice): ChosenEvidence {
  const { source, evidence } = selectEvidence<MaskEvidence>(card, choice.source);
  const band = choice.time ? evidence.bands[choice.time] : null;
  return {
    source,
    band: choice.time,
    observations: band ? band.count : evidence.total_observations,
    maskOf: (id) => (band ? band.dimensions[id].mask : evidence.overall[id].mask),
  };
}

export function plainLines(ev: ChosenEvidence, ids: readonly CategoryId[]): PlainLine[] {
  const tone = toneFor(ev.source, ev.observations);
  return ids.map((id) => describeMask(id, ev.maskOf(id), tone));
}

/**
 * Characteristics that matter a great deal to some people, taken from what was actually recorded (any visit in the
 * evidence set). Returned in a fixed order of significance; the card shows the first, the profile shows them all.
 */
export interface SignificantNote {
  id: CategoryId;
  icon: IconName;
  /** "Unpredictable sounds", "Flickering or glaring light", "Strong smells", "Can be hard to leave". */
  what: string;
}
const SIGNIFICANT: readonly { id: CategoryId; icon: IconName; what: string; min: Rating }[] = [
  { id: 'sound_predictability', icon: 'audio-waveform', what: 'Unpredictable sounds', min: 4 },
  { id: 'lighting_quality', icon: 'lightbulb', what: 'Flickering or glaring light', min: 5 },
  { id: 'smell', icon: 'wind', what: 'Strong smells', min: 4 },
  { id: 'exit_refuge', icon: 'door-open', what: 'Can be hard to leave', min: 4 },
];
export function significantNotes(ev: ChosenEvidence): SignificantNote[] {
  return SIGNIFICANT.filter((s) => ratingsInMask(ev.maskOf(s.id)).some((r) => r >= s.min)).map(({ id, icon, what }) => ({ id, icon, what }));
}
/** "Unpredictable sounds recorded" / "... reported", matching how the evidence was gathered. */
export const noteText = (n: SignificantNote, source: Source): string => `${n.what} ${source === 'official' ? 'recorded' : 'reported'}`;

const BAND_WORD: Record<Exclude<TimeBand, 'unknown'>, string> = { morning: 'morning', midday: 'midday', afternoon: 'afternoon', evening: 'evening', late: 'late evening' };
export const bandWord = (b: Exclude<TimeBand, 'unknown'>): string => BAND_WORD[b];
export const bandName = (b: TimeBand): string => TIME_BAND_LABELS[b].split(' (')[0] as string;

/** The one short line saying where the words come from; official and community are always named apart. */
export function basisText(source: Source, observations: number, band: Exclude<TimeBand, 'unknown'> | null = null, demo = false): string {
  if (observations === 0) return band ? `No ${source === 'official' ? 'visits by our team' : 'visitor reports'} for the ${bandWord(band)} yet` : 'Not yet assessed';
  // In a demonstration deployment every observation is simulated, and the line says so in plain words.
  if (demo) {
    const sim = source === 'official' ? `Based on ${observations} simulated ${observations === 1 ? 'assessment' : 'assessments'}` : `Based on ${observations} simulated visitor ${observations === 1 ? 'report' : 'reports'}`;
    return band ? `${sim}, ${bandWord(band)} only` : sim;
  }
  const base = source === 'official' ? `Based on ${observations} ${observations === 1 ? 'visit' : 'visits'} by our team` : `Based on ${observations} visitor ${observations === 1 ? 'report' : 'reports'}`;
  return band ? `${base}, ${bandWord(band)} only` : base;
}

/** Quiet space, only where it is known. Unknown is never shown as absent, and never inferred from any rating. */
export function refugeLine(card: { refuge_status: FacilityStatus }): string | null {
  if (card.refuge_status === 'present') return 'Quiet space available';
  if (card.refuge_status === 'absent') return 'No quiet space';
  return null;
}

/**
 * A short lead for a profile with no moderator-written summary, from the three characteristics every card shows. Each
 * sentence names its subject and carries its own hedge ("Sound recorded as loud", "Sound varies"); unknown ones are left
 * out, never guessed. A written public_summary always wins over this.
 */
export function leadSentence(lines: readonly PlainLine[], source: Source): string {
  const known = lines.filter((l) => l.known && CARD_PLAIN_IDS.includes(l.id));
  if (known.length === 0) return 'There is not enough information about this place yet.';
  const lower = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);
  const sentence = known.map((l) => (l.varies ? `${l.text}.` : `${l.label} ${lower(l.text)}.`)).join(' ');
  return source === 'official' ? sentence : `${sentence} This is what visitors have told us, so it may vary.`;
}
