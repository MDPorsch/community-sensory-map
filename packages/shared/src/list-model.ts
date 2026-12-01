// The LIGHTWEIGHT list read model (owner decision 1 Dec 2026: separate lightweight list and detailed location models).
//
// A place on the list needs: who and where it is, the quiet-space fact, and, for the filters and the plain-language
// words, WHICH VALUES were recorded for each characteristic (a bitmask), overall and per time of day, for each evidence
// set. That is all the filter and the wording use, so nothing else is sent: no distributions, medians, counts per
// rating or per-dimension totals. Official and community stay separate sets. The detailed profile keeps its own model.
// Measured on the fictional fixtures this is roughly a fifth of the previous list payload.
import type { MaskCard, MaskEvidence, OperationalStatus, Verification } from './aggregation.ts';
import { CATEGORY_IDS, FACILITY_IDS, FACILITY_STATUSES, LOCATION_CATEGORIES, TIME_BANDS } from './framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, LocationCategory } from './framework.ts';

/** What every consumer of a place (words, filters, templates, map) is given, whether it came from the database or the wire. */
export interface PlaceCard extends MaskCard {
  id: string;
  name: string;
  address: string;
  category: LocationCategory;
  latitude: number;
  longitude: number;
  operational_status: OperationalStatus;
  last_observed: string | null;
  refuge_status: FacilityStatus;
  facilities: Record<FacilityId, FacilityStatus>;
}

/** [observations in the time of day, masks in framework order, unknown counts in framework order]; [0, [], []] when empty. */
export type ListBand = [number, number[], number[]];
export interface ListEvidence {
  /** Observations in the set (including partial ones). When 0 nothing else is present. */
  n: number;
  /** Per characteristic (framework order): bitmask of the ratings recorded, bit (rating - 1). */
  m?: number[];
  /** Per characteristic: observations that did not rate it. */
  u?: number[];
  /** Per time of day in TIME_BANDS order. */
  b?: ListBand[];
}
export interface ListCard {
  id: string;
  name: string;
  address: string;
  category: LocationCategory;
  latitude: number;
  longitude: number;
  verification: Verification;
  operational_status: OperationalStatus;
  last_observed: string | null;
  refuge_status: FacilityStatus;
  /** One letter per facility in FACILITY_IDS order: p present, a absent, u not confirmed. */
  facilities: string;
  official: ListEvidence;
  community: ListEvidence;
}

const FACILITY_CODE: Record<FacilityStatus, string> = { present: 'p', absent: 'a', unknown: 'u' };
const FACILITY_FROM: Record<string, FacilityStatus> = { p: 'present', a: 'absent', u: 'unknown' };

function packEvidence(e: MaskEvidence): ListEvidence {
  if (e.total_observations === 0) return { n: 0 };
  return {
    n: e.total_observations,
    m: CATEGORY_IDS.map((id) => e.overall[id].mask),
    u: CATEGORY_IDS.map((id) => e.overall[id].unknown_count),
    b: TIME_BANDS.map((band): ListBand => {
      const x = e.bands[band];
      return x.count === 0 ? [0, [], []] : [x.count, CATEGORY_IDS.map((id) => x.dimensions[id].mask), CATEGORY_IDS.map((id) => x.dimensions[id].unknown_count)];
    }),
  };
}

export function toListCard(c: PlaceCard): ListCard {
  return {
    id: c.id,
    name: c.name,
    address: c.address,
    category: c.category,
    latitude: c.latitude,
    longitude: c.longitude,
    verification: c.verification,
    operational_status: c.operational_status,
    last_observed: c.last_observed,
    refuge_status: c.refuge_status,
    facilities: FACILITY_IDS.map((f) => FACILITY_CODE[c.facilities[f]]).join(''),
    official: packEvidence(c.official),
    community: packEvidence(c.community),
  };
}

const zeros = (): Record<CategoryId, { mask: number; unknown_count: number }> => {
  const out = {} as Record<CategoryId, { mask: number; unknown_count: number }>;
  for (const id of CATEGORY_IDS) out[id] = { mask: 0, unknown_count: 0 };
  return out;
};

function unpackEvidence(e: ListEvidence): MaskEvidence {
  const overall = zeros();
  const bands = {} as MaskEvidence['bands'];
  TIME_BANDS.forEach((band, i) => {
    const dims = zeros();
    const b = e.b?.[i];
    if (b && b[0] > 0) CATEGORY_IDS.forEach((id, k) => (dims[id] = { mask: b[1][k] as number, unknown_count: b[2][k] as number }));
    bands[band] = { count: b ? b[0] : 0, dimensions: dims };
  });
  if (e.n > 0) CATEGORY_IDS.forEach((id, k) => (overall[id] = { mask: (e.m?.[k] as number) ?? 0, unknown_count: (e.u?.[k] as number) ?? 0 }));
  return { total_observations: e.n, overall, bands };
}

export function hydrate(l: ListCard): PlaceCard {
  const facilities = {} as Record<FacilityId, FacilityStatus>;
  FACILITY_IDS.forEach((f, i) => (facilities[f] = FACILITY_FROM[l.facilities.charAt(i)] ?? 'unknown'));
  return {
    id: l.id,
    name: l.name,
    address: l.address,
    category: l.category,
    latitude: l.latitude,
    longitude: l.longitude,
    verification: l.verification,
    operational_status: l.operational_status,
    last_observed: l.last_observed,
    refuge_status: l.refuge_status,
    facilities,
    official: unpackEvidence(l.official),
    community: unpackEvidence(l.community),
  };
}

// ---------------------------------------------------------------------------------------------
// Validation of a payload received by the browser (review findings SM-002, SM-003)
// ---------------------------------------------------------------------------------------------

/** Same cap as the database read (spec 02 pilot limit); a larger payload is not a valid read model. */
export const MAX_CARDS = 250;
export type ListValidation = { ok: true; cards: ListCard[] } | { ok: false; reason: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown): v is string => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const oneOf = (list: readonly string[], v: unknown): boolean => isStr(v) && list.includes(v);
const intArray = (v: unknown, length: number, max: number): v is number[] => Array.isArray(v) && v.length === length && v.every((n) => isInt(n, 0, max));

class Bad extends Error {}
function need(cond: boolean, where: string): asserts cond {
  if (!cond) throw new Bad(where);
}

const DIMS = CATEGORY_IDS.length;

function checkEvidence(e: unknown, where: string): void {
  need(isObj(e) && isInt(e['n']), `${where} missing`);
  const n = e['n'] as number;
  if (n === 0) {
    need(e['m'] === undefined && e['u'] === undefined && e['b'] === undefined, `${where} has data but no observations`);
    return;
  }
  need(intArray(e['m'], DIMS, 31), `${where}.m`);
  need(intArray(e['u'], DIMS, n), `${where}.u`);
  const m = e['m'] as number[];
  const u = e['u'] as number[];
  // Every observation either rated a characteristic or did not: nothing recorded means every observation left it out.
  m.forEach((mask, i) => need((mask === 0) === (u[i] === n), `${where}.m[${i}] disagrees with the unknown count`));
  const b = e['b'];
  need(Array.isArray(b) && b.length === TIME_BANDS.length, `${where}.b`);
  let total = 0;
  for (const [i, band] of (b as unknown[]).entries()) {
    need(Array.isArray(band) && band.length === 3 && isInt(band[0], 0, n), `${where}.b[${i}]`);
    const count = band[0] as number;
    total += count;
    if (count === 0) {
      need(Array.isArray(band[1]) && band[1].length === 0 && Array.isArray(band[2]) && band[2].length === 0, `${where}.b[${i}] is empty but has data`);
      continue;
    }
    need(intArray(band[1], DIMS, 31) && intArray(band[2], DIMS, count), `${where}.b[${i}] values`);
    const bm = band[1] as number[];
    const bu = band[2] as number[];
    bm.forEach((mask, k) => need((mask === 0) === (bu[k] === count), `${where}.b[${i}].m[${k}] disagrees with the unknown count`));
  }
  need(total === n, `${where}.b does not add up to the total`);
}

function checkCard(c: unknown, index: number): void {
  const where = `locations[${index}]`;
  need(isObj(c), `${where} is not an object`);
  need(isStr(c['id']) && c['id'] !== '' && c['id'].length <= 64, `${where}.id`);
  need(isStr(c['name']) && c['name'] !== '' && isStr(c['address']), `${where}.name/address`);
  need(oneOf(LOCATION_CATEGORIES, c['category']), `${where}.category`);
  need(typeof c['latitude'] === 'number' && Number.isFinite(c['latitude']) && typeof c['longitude'] === 'number' && Number.isFinite(c['longitude']), `${where}.coordinates`);
  need(oneOf(['community', 'official'], c['verification']), `${where}.verification`);
  need(oneOf(['open', 'temporarily_closed', 'unknown'], c['operational_status']), `${where}.operational_status`);
  need(c['last_observed'] === null || isDate(c['last_observed']), `${where}.last_observed`);
  need(oneOf(FACILITY_STATUSES, c['refuge_status']), `${where}.refuge_status`);
  need(isStr(c['facilities']) && new RegExp(`^[pau]{${FACILITY_IDS.length}}$`).test(c['facilities']), `${where}.facilities`);
  checkEvidence(c['official'], `${where}.official`);
  checkEvidence(c['community'], `${where}.community`);
}

/** Validate the body of GET /api/v1/locations. Never throws; returns a short non-sensitive reason on failure. */
export function validateListPayload(body: unknown): ListValidation {
  try {
    need(isObj(body), 'body is not an object');
    const data = body['data'];
    need(isObj(data), 'data missing');
    const locations = data['locations'];
    need(Array.isArray(locations), 'data.locations is not a list');
    need(locations.length <= MAX_CARDS, 'too many locations');
    const seen = new Set<string>();
    locations.forEach((c, i) => {
      checkCard(c, i);
      const id = (c as Obj)['id'] as string;
      need(!seen.has(id), `locations[${i}].id is repeated`);
      seen.add(id);
    });
    return { ok: true, cards: locations as ListCard[] };
  } catch (e) {
    return { ok: false, reason: e instanceof Bad ? e.message : 'unreadable payload' };
  }
}

/**
 * A short change-detection fingerprint of one list card (FNV-1a over its JSON). NOT a security hash: it only lets the
 * page notice that a place changed between the server render and the API read. Deterministic for equal cards.
 */
export function cardRevision(card: unknown): string {
  const s = JSON.stringify(card);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export interface RenderedCard {
  id: string;
  /** The revision the server stamped on the card (data-rev), or '' when absent. */
  rev: string;
}

export interface Reconciliation {
  /** API cards that also have a card on the page: the only ones filtering may report. */
  usable: ListCard[];
  /** On the page but no longer in the API (archived or unpublished since the render): hide. */
  withdrawn: string[];
  /** In the API but not on the page (published since the render): cannot be shown until the page is refreshed. */
  added: string[];
  /** On both, but the evidence changed since the render. */
  changed: string[];
  inSync: boolean;
}

export function reconcile(rendered: readonly RenderedCard[], apiCards: readonly ListCard[]): Reconciliation {
  const onPage = new Map(rendered.map((r) => [r.id, r.rev]));
  const inApi = new Set(apiCards.map((c) => c.id));
  const usable = apiCards.filter((c) => onPage.has(c.id));
  const withdrawn = rendered.filter((r) => !inApi.has(r.id)).map((r) => r.id);
  const added = apiCards.filter((c) => !onPage.has(c.id)).map((c) => c.id);
  const changed = usable.filter((c) => onPage.get(c.id) !== cardRevision(c)).map((c) => c.id);
  return { usable, withdrawn, added, changed, inSync: withdrawn.length === 0 && added.length === 0 && changed.length === 0 };
}
