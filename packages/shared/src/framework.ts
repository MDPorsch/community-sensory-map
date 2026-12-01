// Framework v1.0 definitions. Source of truth: contracts/framework.json (copied to
// packages/shared/framework.json; scripts/verify-config.mjs asserts they are identical).
import frameworkJson from '../framework.json' with { type: 'json' };

export const FRAMEWORK_VERSION = '1.0';

export const CATEGORY_IDS = [
  'sound_level',
  'sound_predictability',
  'lighting_level',
  'lighting_quality',
  'crowd_level',
  'smell',
  'visual_stimulation',
  'exit_refuge',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

/** Quick form asks exactly these four (spec 01-product, 03-data-api). */
export const QUICK_CATEGORY_IDS = ['sound_level', 'lighting_level', 'crowd_level', 'exit_refuge'] as const;
export type QuickCategoryId = (typeof QUICK_CATEGORY_IDS)[number];

export type Rating = 1 | 2 | 3 | 4 | 5;
export const RATING_VALUES: readonly Rating[] = [1, 2, 3, 4, 5];
/** Ratings are 1-5 or null (not assessed). null is never zero. */
export type RatingOrNull = Rating | null;
export type Ratings = Record<CategoryId, RatingOrNull>;

export const TIME_BANDS = ['morning', 'midday', 'afternoon', 'evening', 'late', 'unknown'] as const;
export type TimeBand = (typeof TIME_BANDS)[number];
export const TIME_BAND_LABELS: Record<TimeBand, string> = {
  morning: 'Morning (before 11:00)',
  midday: 'Midday (11:00 to 13:59)',
  afternoon: 'Afternoon (14:00 to 16:59)',
  evening: 'Evening (17:00 to 19:59)',
  late: 'Late (20:00 or later)',
  unknown: 'Not sure',
};

export const SOURCES = ['community', 'official'] as const;
export type Source = (typeof SOURCES)[number];

export const FACILITY_IDS = [
  'accessible_toilet',
  'standard_toilet',
  'baby_change',
  'seating',
  'step_free',
  'quiet_hours',
  'staff_awareness',
  'assistance_dogs',
  'headphones_ok',
] as const;
export type FacilityId = (typeof FACILITY_IDS)[number];
export const FACILITY_STATUSES = ['present', 'absent', 'unknown'] as const;
export type FacilityStatus = (typeof FACILITY_STATUSES)[number];
export const FACILITY_LABELS: Record<FacilityId, string> = {
  accessible_toilet: 'Accessible toilet',
  standard_toilet: 'Standard toilet',
  baby_change: 'Baby changing',
  seating: 'Seating',
  step_free: 'Step-free access',
  quiet_hours: 'Quiet hours advertised by the venue',
  staff_awareness: 'Staff awareness information',
  assistance_dogs: 'Assistance dogs welcome',
  headphones_ok: 'Headphones welcome',
};

export const LOCATION_CATEGORIES = [
  'library',
  'park_garden',
  'museum_gallery',
  'cafe_restaurant',
  'shopping',
  'community_centre',
  'leisure',
  'transport',
  'other',
] as const;
export type LocationCategory = (typeof LOCATION_CATEGORIES)[number];
export const LOCATION_CATEGORY_LABELS: Record<LocationCategory, string> = {
  library: 'Library',
  park_garden: 'Park or garden',
  museum_gallery: 'Museum or gallery',
  cafe_restaurant: 'Cafe or restaurant',
  shopping: 'Shopping',
  community_centre: 'Community centre',
  leisure: 'Leisure',
  transport: 'Transport',
  other: 'Other',
};

export type Anchors = Record<Rating, string>;
export interface CategoryDefinition {
  id: CategoryId;
  label: string;
  icon: string;
  anchors: Anchors;
}

function toAnchors(raw: Record<string, string>): Anchors {
  const out = {} as Anchors;
  for (const r of RATING_VALUES) {
    const text = raw[String(r)];
    if (typeof text !== 'string' || text.length === 0) throw new Error(`framework.json: missing anchor ${r}`);
    out[r] = text;
  }
  return out;
}

function loadCategories(): readonly CategoryDefinition[] {
  const byId = new Map(frameworkJson.categories.map((c) => [c.id, c]));
  return CATEGORY_IDS.map((id) => {
    const c = byId.get(id);
    if (!c) throw new Error(`framework.json: missing category ${id}`);
    return { id, label: c.label, icon: c.icon, anchors: toAnchors(c.anchors) };
  });
}

if (frameworkJson.version !== FRAMEWORK_VERSION) {
  throw new Error(`framework.json version ${frameworkJson.version} does not match ${FRAMEWORK_VERSION}`);
}
if (frameworkJson.categories.length !== CATEGORY_IDS.length) {
  throw new Error('framework.json: unexpected number of categories');
}

/** Ordered category definitions (framework order, spec 01-product). */
export const CATEGORIES: readonly CategoryDefinition[] = loadCategories();

export function categoryLabel(id: CategoryId): string {
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown category ${id}`);
  return c.label;
}

export function isCategoryId(v: unknown): v is CategoryId {
  return typeof v === 'string' && (CATEGORY_IDS as readonly string[]).includes(v);
}
export function isTimeBand(v: unknown): v is TimeBand {
  return typeof v === 'string' && (TIME_BANDS as readonly string[]).includes(v);
}
export function isFacilityId(v: unknown): v is FacilityId {
  return typeof v === 'string' && (FACILITY_IDS as readonly string[]).includes(v);
}

/** Public framework document served by GET /api/v1/framework. */
export function publicFramework() {
  return {
    version: FRAMEWORK_VERSION,
    status: frameworkJson.status,
    scale: [1, 2, 3, 4, 5] as const,
    categories: CATEGORIES,
    quick_categories: QUICK_CATEGORY_IDS,
    facilities: FACILITY_IDS.map((id) => ({ id, label: FACILITY_LABELS[id] })),
    time_bands: TIME_BANDS.map((id) => ({ id, label: TIME_BAND_LABELS[id] })),
  };
}
