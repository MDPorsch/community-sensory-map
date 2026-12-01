// Sensory preferences as the visitor sees them (owner decision 1 Dec 2026): plain choices that map onto the five-level
// framework internally. Low = ratings 1-2, moderate = 3, high = 4-5. Higher and lower are offered with equal weight:
// no option is recommended, ordered first for a reason, or worded as better or worse than another.
// PROVISIONAL wording, to be reviewed with neurodivergent contributors.
import type { CategoryId, Rating } from './framework.ts';
import type { Bucket } from './plain.ts';

export const BUCKET_RATINGS: Record<Bucket, readonly Rating[]> = { low: [1, 2], mid: [3], high: [4, 5] };

export interface PreferenceGroup {
  id: CategoryId;
  legend: string;
  options: readonly [Bucket, string][];
  /** Shown first; the rest sit under "More preferences". */
  primary: boolean;
}

export const PREFERENCE_GROUPS: readonly PreferenceGroup[] = [
  { id: 'sound_level', legend: 'Sound', primary: true, options: [['low', 'Quiet'], ['mid', 'Moderate'], ['high', 'Loud']] },
  { id: 'lighting_level', legend: 'Light', primary: true, options: [['low', 'Dim'], ['mid', 'Moderate brightness'], ['high', 'Bright']] },
  { id: 'crowd_level', legend: 'Crowds', primary: true, options: [['low', 'Few people'], ['mid', 'Some people'], ['high', 'Busy']] },
];

export const MORE_PREFERENCE_GROUPS: readonly PreferenceGroup[] = [
  { id: 'sound_predictability', legend: 'Sound pattern', primary: false, options: [['low', 'Predictable'], ['mid', 'Mixed'], ['high', 'Unpredictable']] },
  { id: 'lighting_quality', legend: 'Light quality', primary: false, options: [['low', 'Natural or warm'], ['mid', 'Mixed'], ['high', 'Cool or flickering']] },
  { id: 'smell', legend: 'Smell', primary: false, options: [['low', 'Light smell'], ['mid', 'Some smell'], ['high', 'Strong smell']] },
  { id: 'visual_stimulation', legend: 'Visual activity', primary: false, options: [['low', 'Calm'], ['mid', 'Moderate'], ['high', 'Busy']] },
  { id: 'exit_refuge', legend: 'Leaving', primary: false, options: [['low', 'Easy to leave'], ['mid', 'Slightly harder'], ['high', 'Hard to leave']] },
];

export function ratingsFor(buckets: readonly string[]): Rating[] {
  const out = new Set<Rating>();
  for (const b of buckets) for (const r of BUCKET_RATINGS[b as Bucket] ?? []) out.add(r);
  return [...out].sort((a, c) => a - c);
}
