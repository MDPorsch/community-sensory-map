// What a place card shows, as a pure function of the card and the evidence choices (source, time of day).
//
// Spec 03 "Evidence selection": official and community evidence are never blended, and the evidence a filter evaluates
// is the evidence the card must display (review finding SM-001). The server renders the default view; the browser
// recomputes this same view from the same read model when the visitor changes the source or the time of day, so a
// card can never show one set of values while having been matched on another. Plain text out; escape at the sink.
import { evidenceVolume, EVIDENCE_VOLUME_TEXT, selectEvidence } from './aggregation.ts';
import type { LocationCard, SourcePreference } from './aggregation.ts';
import type { FilterTime } from './filtering.ts';
import { TIME_BAND_LABELS } from './framework.ts';
import type { CategoryId, Source } from './framework.ts';
import { categoryDefinition, describeDimension, describeMask, pluralize, sourceName } from './present.ts';

/** The three dimensions every card summarises (spec 04 "Explore"). */
export const CARD_DIMENSIONS: readonly CategoryId[] = ['sound_level', 'lighting_level', 'crowd_level'];

export interface CardEvidenceChoice {
  source: SourcePreference;
  time: FilterTime | null;
}

export const DEFAULT_CHOICE: CardEvidenceChoice = { source: 'auto', time: null };

export interface CardDimensionView {
  id: CategoryId;
  label: string;
  text: string;
}

export interface CardEvidenceView {
  /** Which evidence set the lines below describe. */
  source: Source;
  /** The single time of day the lines describe, or null for all recorded visits. */
  band: FilterTime | null;
  /** True when this differs from the place's general summary (another source, or one time of day). */
  filtered: boolean;
  observations: number;
  /** One plain sentence saying what the lines below are based on. */
  basis: string;
  dimensions: CardDimensionView[];
}

function unitFor(source: Source): [string, string] {
  return source === 'official' ? ['visit', 'visits'] : ['contribution', 'contributions'];
}

export function cardEvidenceView(card: LocationCard, choice: CardEvidenceChoice): CardEvidenceView {
  const general = selectEvidence(card, 'auto');
  const { source, evidence } = selectEvidence(card, choice.source);
  const band = choice.time;
  const bandSummary = band ? evidence.bands[band] : null;
  const observations = bandSummary ? bandSummary.count : evidence.total_observations;
  const filtered = band !== null || source !== general.source;
  const [one, many] = unitFor(source);

  const dimensions = CARD_DIMENSIONS.map((id): CardDimensionView => {
    const def = categoryDefinition(id);
    const text = bandSummary
      ? describeMask(def, bandSummary.dimensions[id].mask, bandSummary.dimensions[id].unknown_count)
      : describeDimension(def, evidence.overall[id]);
    return { id, label: def.label, text };
  });

  const volume = EVIDENCE_VOLUME_TEXT[evidenceVolume(observations)];
  let basis: string;
  if (!filtered) {
    basis =
      observations > 0
        ? `${sourceName(source)}: ${pluralize(observations, one, many)}. ${volume}.`
        : 'No sensory observations yet.';
  } else {
    const what = source === 'official' ? 'official assessments' : 'community contributions';
    const when = band ? ` from ${TIME_BAND_LABELS[band].toLowerCase()} visits` : '';
    basis =
      observations > 0
        ? `Showing ${what}${when}: ${pluralize(observations, one, many)}. ${volume}.`
        : `No ${what}${when} for these choices.`;
  }
  return { source, band, filtered, observations, basis, dimensions };
}
