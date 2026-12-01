// Read-model validation and snapshot reconciliation for the browser enhancement (review findings SM-002, SM-003).
//
// The page is rendered by the server from one database read; the browser later fetches /api/v1/locations, which is a
// SECOND read. Places can be published, archived or re-assessed in between, and a response can be malformed (a proxy,
// a bad deploy, a truncated body). So before any filtering the payload is validated structurally and then reconciled
// against the cards that are actually on the page:
//   - a match is only ever reported for a card the visitor can see (no phantom "3 places match" with 2 cards);
//   - a place that disappeared from the API is hidden (its profile would now answer 404);
//   - a place that appeared is not invented client-side; the visitor is told to refresh instead.
// Pure and dependency-free so it is unit-tested and shared with the browser bundle.
import { WINDOW_DAYS } from './aggregation.ts';
import type { LocationCard } from './aggregation.ts';
import { CATEGORY_IDS, FACILITY_IDS, FACILITY_STATUSES, LOCATION_CATEGORIES, RATING_VALUES, TIME_BANDS } from './framework.ts';

/** Same cap as the database read (spec 02 pilot limit); a larger payload is not a valid read model. */
export const MAX_CARDS = 250;

export type Validation = { ok: true; cards: LocationCard[] } | { ok: false; reason: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown): v is string => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const oneOf = (list: readonly string[], v: unknown): boolean => isStr(v) && list.includes(v);
const isRatingOrNull = (v: unknown): boolean => v === null || (typeof v === 'number' && (RATING_VALUES as readonly number[]).includes(v));

class Bad extends Error {}
function need(cond: boolean, where: string): asserts cond {
  if (!cond) throw new Bad(where);
}

function checkDimension(d: unknown, where: string): void {
  need(isObj(d), `${where} missing`);
  need(isInt(d['count']) && isInt(d['unknown_count']), `${where} counts`);
  need(isRatingOrNull(d['min']) && isRatingOrNull(d['max']) && isRatingOrNull(d['median_low']) && isRatingOrNull(d['median_high']), `${where} range`);
  const dist = d['distribution'];
  need(Array.isArray(dist) && dist.length === 5 && dist.every((n) => isInt(n)), `${where} distribution`);
  const counts = dist as number[];
  need(isInt(d['mask'], 0, 31), `${where} mask`);
  const sum = counts.reduce((a, b) => a + b, 0);
  need(sum === d['count'], `${where} distribution does not add up`);
  const mask = counts.reduce((m, n, i) => (n > 0 ? m | (1 << i) : m), 0);
  need(mask === d['mask'], `${where} mask does not match distribution`);
  need((d['count'] === 0) === (d['min'] === null && d['max'] === null && d['median_low'] === null && d['median_high'] === null), `${where} range/count mismatch`);
}

function checkEvidence(e: unknown, where: string): void {
  need(isObj(e), `${where} missing`);
  need(isInt(e['total_observations']), `${where} total`);
  need(e['latest_observed'] === null || isDate(e['latest_observed']), `${where} latest_observed`);
  const total = e['total_observations'] as number;
  const overall = e['overall'];
  need(isObj(overall), `${where}.overall missing`);
  for (const id of CATEGORY_IDS) {
    checkDimension(overall[id], `${where}.overall.${id}`);
    const d = overall[id] as Obj;
    need((d['count'] as number) + (d['unknown_count'] as number) === total, `${where}.overall.${id} does not add up to the total`);
  }
  const bands = e['bands'];
  need(isObj(bands), `${where}.bands missing`);
  let bandTotal = 0;
  for (const b of TIME_BANDS) {
    const band = bands[b];
    need(isObj(band) && isInt(band['count']), `${where}.bands.${b} missing`);
    bandTotal += band['count'] as number;
    const dims = band['dimensions'];
    need(isObj(dims), `${where}.bands.${b}.dimensions missing`);
    for (const id of CATEGORY_IDS) {
      const d = dims[id];
      need(isObj(d) && isInt(d['mask'], 0, 31) && isInt(d['unknown_count']), `${where}.bands.${b}.${id}`);
      need((d['unknown_count'] as number) <= (band['count'] as number), `${where}.bands.${b}.${id} unknown exceeds band size`);
    }
  }
  need(bandTotal === total, `${where}.bands do not add up to the total`);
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
  need(c['official_reviewed_at'] === null || isStr(c['official_reviewed_at']), `${where}.official_reviewed_at`);
  need(oneOf(FACILITY_STATUSES, c['refuge_status']), `${where}.refuge_status`);
  const facilities = c['facilities'];
  need(isObj(facilities), `${where}.facilities missing`);
  for (const f of FACILITY_IDS) need(oneOf(FACILITY_STATUSES, facilities[f]), `${where}.facilities.${f}`);
  checkEvidence(c['official'], `${where}.official`);
  checkEvidence(c['community'], `${where}.community`);
}

/** Validate the body of GET /api/v1/locations. Never throws; returns a short non-sensitive reason on failure. */
export function validateLocationsPayload(body: unknown): Validation {
  try {
    need(isObj(body), 'body is not an object');
    const data = body['data'];
    need(isObj(data), 'data missing');
    const locations = data['locations'];
    need(Array.isArray(locations), 'data.locations is not a list');
    need(locations.length <= MAX_CARDS, 'too many locations');
    need(data['window_days'] === undefined || data['window_days'] === WINDOW_DAYS, 'unexpected summary window');
    const seen = new Set<string>();
    locations.forEach((c, i) => {
      checkCard(c, i);
      const id = (c as Obj)['id'] as string;
      need(!seen.has(id), `locations[${i}].id is repeated`);
      seen.add(id);
    });
    return { ok: true, cards: locations as LocationCard[] };
  } catch (e) {
    return { ok: false, reason: e instanceof Bad ? e.message : 'unreadable payload' };
  }
}

/**
 * A short change-detection fingerprint of one card (FNV-1a over its JSON). NOT a security hash: it only lets the page
 * notice that a place changed between the server render and the API read. Deterministic for equal cards.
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
  usable: LocationCard[];
  /** On the page but no longer in the API (archived or unpublished since the render): hide. */
  withdrawn: string[];
  /** In the API but not on the page (published since the render): cannot be shown until the page is refreshed. */
  added: string[];
  /** On both, but the evidence changed since the render. */
  changed: string[];
  inSync: boolean;
}

export function reconcile(rendered: readonly RenderedCard[], apiCards: readonly LocationCard[]): Reconciliation {
  const onPage = new Map(rendered.map((r) => [r.id, r.rev]));
  const inApi = new Set(apiCards.map((c) => c.id));
  const usable = apiCards.filter((c) => onPage.has(c.id));
  const withdrawn = rendered.filter((r) => !inApi.has(r.id)).map((r) => r.id);
  const added = apiCards.filter((c) => !onPage.has(c.id)).map((c) => c.id);
  const changed = usable.filter((c) => onPage.get(c.id) !== cardRevision(c)).map((c) => c.id);
  return { usable, withdrawn, added, changed, inSync: withdrawn.length === 0 && added.length === 0 && changed.length === 0 };
}
