// Plain-language descriptions of a place (Product Direction v2, spec/07). PROVISIONAL wording: the phrases are a design
// proposal to be validated with neurodivergent contributors before they are treated as final.
//
// The five-level framework stays the single source of truth; this only chooses words for it. Rules that protect people:
//  - never a number or a score in the words; one source at a time (official and community are never blended);
//  - the verb carries how much we know: "Assessed as ..." (a structured staff assessment), "Usually ..." (five or more
//    visitor reports), "Seemed ..." (fewer than five). Limited evidence is never worded as a guaranteed condition;
//  - when the evidence spans more than one level (or the two middle values fall in different bands) the phrase says it
//    varies instead of picking a side;
//  - a dimension nobody has assessed produces no phrase at all (nothing is invented).
import { evidenceVolume, selectEvidence } from './aggregation.ts';
import type { DimensionSummary, LocationCard, SourcePreference } from './aggregation.ts';
import type { CategoryId, Source } from './framework.ts';
import type { IconName } from './icons.ts';

export type Tone = 'assessed' | 'usually' | 'seemed';

export interface PlainLine {
  id: CategoryId;
  icon: IconName;
  /** Short label for the characteristic, e.g. "Sound". */
  label: string;
  /** The phrase, e.g. "Assessed as quiet" or "Sound varies". */
  text: string;
  tone: Tone;
  /** True when the evidence is limited (the wording is tentative). */
  tentative: boolean;
  varies: boolean;
}

type Band = 'low' | 'mid' | 'high';
const bandOf = (r: number): Band => (r <= 2 ? 'low' : r === 3 ? 'mid' : 'high');

interface Lexicon {
  icon: IconName;
  label: string;
  /** Adjective phrase per band, used after the tone prefix. */
  adj: Record<Band, string>;
  /** Used when the evidence spans levels. */
  varies: string;
}

const LEXICON: Partial<Record<CategoryId, Lexicon>> = {
  sound_level: { icon: 'volume-2', label: 'Sound', adj: { low: 'quiet', mid: 'moderately noisy', high: 'loud' }, varies: 'Sound varies' },
  lighting_level: { icon: 'sun', label: 'Light', adj: { low: 'softly lit', mid: 'evenly lit', high: 'brightly lit' }, varies: 'Lighting varies' },
  crowd_level: { icon: 'users', label: 'Crowds', adj: { low: 'uncrowded', mid: 'moderately busy', high: 'busy' }, varies: 'Crowds vary' },
  smell: { icon: 'wind', label: 'Smell', adj: { low: 'unscented', mid: 'lightly scented', high: 'strongly scented' }, varies: 'Smells vary' },
  visual_stimulation: { icon: 'eye', label: 'Looks', adj: { low: 'calm to look at', mid: 'moderately busy to look at', high: 'visually busy' }, varies: 'What there is to see varies' },
  exit_refuge: { icon: 'door-open', label: 'Leaving', adj: { low: 'easy to leave', mid: 'slightly harder to leave', high: 'hard to leave quickly' }, varies: 'Ease of leaving varies' },
};

export const PLAIN_IDS = Object.keys(LEXICON) as CategoryId[];
/** The three characteristics shown on every card, always in this order so cards can be compared at a glance. */
export const CARD_PLAIN_IDS: readonly CategoryId[] = ['sound_level', 'lighting_level', 'crowd_level'];

export function toneFor(source: Source, observations: number): Tone {
  if (source === 'official') return 'assessed';
  return evidenceVolume(observations) === 'limited' ? 'seemed' : 'usually';
}

const PREFIX: Record<Tone, string> = { assessed: 'Assessed as ', usually: 'Usually ', seemed: 'Seemed ' };

function describe(id: CategoryId, dim: DimensionSummary, tone: Tone): PlainLine | null {
  const lex = LEXICON[id];
  if (!lex || dim.count === 0 || dim.min === null || dim.max === null || dim.median_low === null || dim.median_high === null) return null;
  const spread = dim.max - dim.min >= 2;
  const split = bandOf(dim.median_low) !== bandOf(dim.median_high);
  const varies = spread || split;
  const text = varies ? lex.varies : `${PREFIX[tone]}${lex.adj[bandOf(dim.median_low)]}`;
  return { id, icon: lex.icon, label: lex.label, text, tone, tentative: tone === 'seemed', varies };
}

export interface PlainView {
  source: Source;
  observations: number;
  lines: PlainLine[];
  /** One plain sentence saying where the lines come from; keeps official and community visibly separate. */
  basis: string;
}

/** The lines for a set of characteristics, from ONE evidence set (never blended). */
export function plainView(card: LocationCard, ids: readonly CategoryId[], preference: SourcePreference = 'auto'): PlainView {
  const { source, evidence } = selectEvidence(card, preference);
  const tone = toneFor(source, evidence.total_observations);
  const lines = ids.flatMap((id) => describe(id, evidence.overall[id], tone) ?? []);
  const n = evidence.total_observations;
  const basis =
    n === 0
      ? 'No information yet'
      : source === 'official'
        ? `Based on ${n} ${n === 1 ? 'visit' : 'visits'} by our team`
        : `Based on ${n} visitor ${n === 1 ? 'report' : 'reports'}`;
  return { source, observations: n, lines, basis };
}

/** Quiet-space line for cards: only where it is known (unknown is never shown as absent, nor invented). */
export function refugeLine(card: Pick<LocationCard, 'refuge_status'>): string | null {
  if (card.refuge_status === 'present') return 'Quiet space available';
  if (card.refuge_status === 'absent') return 'No quiet space';
  return null;
}

/**
 * Fallback lead for a profile that has no moderator-written summary: one short sentence per characteristic, each already
 * carrying its own hedge ("Assessed as", "Usually", "Seemed", "... varies"). A written public_summary always wins.
 */
export function leadSentence(view: PlainView): string {
  if (view.lines.length === 0) return 'There is not enough information about this place yet.';
  const sentences = view.lines.slice(0, 3).map((l) => `${l.text}.`);
  return view.source === 'official' ? sentences.join(' ') : `${sentences.join(' ')} This is what visitors have told us, so it may vary.`;
}
