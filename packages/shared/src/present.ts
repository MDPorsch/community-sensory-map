// Presentation helpers shared by server templates and browser enhancements (plain text out; escape at the sink).
import { CATEGORIES } from './framework.ts';
import type { CategoryDefinition, Rating, Source } from './framework.ts';
import type { DimensionSummary, LocationCard } from './aggregation.ts';

/** "Quiet: low-volume conversation possible." -> "Quiet". Anchors without a colon are returned whole (no trailing full stop). */
export function shortAnchor(anchor: string): string {
  const i = anchor.indexOf(':');
  const head = i > 0 ? anchor.slice(0, i) : anchor;
  return head.replace(/[.;]\s*$/, '').trim();
}

export function ratingWord(def: CategoryDefinition, r: Rating): string {
  return shortAnchor(def.anchors[r]);
}

/** Plain-text summary of one dimension: never a decimal, never a score; says so when nothing was assessed. */
export function describeDimension(def: CategoryDefinition, dim: DimensionSummary): string {
  if (dim.count === 0 || dim.min === null || dim.max === null || dim.median_low === null || dim.median_high === null) {
    return 'Not yet assessed';
  }
  const range = dim.min === dim.max ? `${dim.min} of 5` : `${dim.min} to ${dim.max} of 5`;
  const mid =
    dim.median_low === dim.median_high
      ? ratingWord(def, dim.median_low)
      : `${ratingWord(def, dim.median_low)} to ${ratingWord(def, dim.median_high)}`;
  return `${mid} (${range})`;
}

export function categoryDefinition(id: string): CategoryDefinition {
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown category ${id}`);
  return c;
}

const longDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
/** "2026-11-20" -> "20 November 2026" (calendar date; no time zone shift). */
export function formatDateLong(iso: string): string {
  return longDate.format(new Date(`${iso}T00:00:00Z`));
}

export function formatDateTimeAsDate(timestamp: string): string {
  return formatDateLong(timestamp.slice(0, 10));
}

export type SourceLabel = 'Officially assessed' | 'Community-contributed' | 'Awaiting sensory observations';

export function sourceLabel(card: Pick<LocationCard, 'verification' | 'community'>): SourceLabel {
  if (card.verification === 'official') return 'Officially assessed';
  if (card.community.total_observations > 0) return 'Community-contributed';
  return 'Awaiting sensory observations';
}

export function sourceName(s: Source): string {
  return s === 'official' ? 'Official assessment' : 'Community contributions';
}

export function pluralize(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
