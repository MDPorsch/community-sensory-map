// What a place card shows, as a pure function of the place and the evidence choices (source, time of day).
//
// Spec 03 "Evidence selection": official and community evidence are never blended, and the evidence a filter evaluates
// is the evidence the card must display (review finding SM-001). The server renders the default view; the browser
// recomputes this same view from the same compact read model when the visitor changes the source or the time of day, so a
// card can never show one set of values while having been matched on another. Plain text out; escape at the sink.
// Wording: owner-approved plain language (plain.ts), provisional until reviewed with neurodivergent contributors.
import { selectEvidence } from './aggregation.ts';
import type { MaskCard, MaskEvidence } from './aggregation.ts';
import type { FilterTime } from './filtering.ts';
import { CARD_PLAIN_IDS, bandWord, basisText, chooseEvidence, noteText, plainLines, refugeLine, significantNotes } from './plain.ts';
import type { EvidenceChoice, PlainLine } from './plain.ts';
import type { IconName } from './icons.ts';
import type { FacilityStatus, Source } from './framework.ts';

export type CardEvidenceChoice = EvidenceChoice;
export const DEFAULT_CHOICE: CardEvidenceChoice = { source: 'auto', time: null };

export interface CardEvidenceView {
  /** Which evidence set the words describe. */
  source: Source;
  /** The single time of day the words describe, or null for all recorded visits. */
  band: FilterTime | null;
  /** True when this differs from the place's general summary (another source, or one time of day). */
  filtered: boolean;
  observations: number;
  /** False when nothing was recorded in the chosen set: the three "No ... information yet" lines are then not shown. */
  assessed: boolean;
  /** One plain line saying where the words come from. */
  basis: string;
  /** Sound, lighting and crowds, always these three, always in this order. */
  lines: PlainLine[];
  /** At most one contextual note about a significant recorded characteristic, or null. */
  note: { icon: IconName; text: string } | null;
  /** Quiet-space line, only where known. */
  refuge: string | null;
}

/** When the visitor chose another source or one time of day, the line says what is being shown. */
function chosenBasis(source: Source, n: number, band: FilterTime | null, demo: boolean): string {
  const what = demo ? (source === 'official' ? 'simulated assessments' : 'simulated visitor reports') : source === 'official' ? "our team's visits" : 'visitor reports';
  return `Showing ${what} (${n})${band ? `, ${bandWord(band)} only` : ''}`;
}

export function cardEvidenceView(card: MaskCard & { refuge_status: FacilityStatus }, choice: CardEvidenceChoice, demo = false): CardEvidenceView {
  const general = selectEvidence<MaskEvidence>(card, 'auto');
  const ev = chooseEvidence(card, choice);
  const filtered = ev.band !== null || ev.source !== general.source;
  const first = significantNotes(ev)[0];
  return {
    source: ev.source,
    band: ev.band,
    filtered,
    observations: ev.observations,
    assessed: ev.observations > 0,
    basis: filtered && ev.observations > 0 ? chosenBasis(ev.source, ev.observations, ev.band, demo) : basisText(ev.source, ev.observations, ev.band, demo),
    lines: plainLines(ev, CARD_PLAIN_IDS),
    note: first ? { icon: first.icon, text: noteText(first, ev.source) } : null,
    refuge: refugeLine(card),
  };
}
