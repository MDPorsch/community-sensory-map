// The admin Worker's database layer. EVERY mutation is one D1 batch (D1's transaction primitive) built on compare-and-set:
//   1. the primary UPDATE/INSERT is guarded by the version/status the staff member saw, and stamps a fresh operation id
//      (`last_operation_id`) on the target;
//   2. the audit row is an INSERT ... SELECT that only exists if the target carries THIS operation id, i.e. only for the
//      winner, in the same transaction (the unique index on (operation_id, entity_type, entity_id, action) backs it up);
//   3. the caller inspects `meta.changes` of the primary statement: 0 means someone else got there first => 409.
// Nothing is ever last-write-wins and an audit record is never written for a failed compare-and-set.
// The actor is the verified Access subject passed in by the router; no body can name an actor.
import { payloadHash } from '../../../packages/shared/src/canonical.ts';
import { CATEGORY_IDS, FACILITY_IDS, FRAMEWORK_VERSION } from '../../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, Ratings } from '../../../packages/shared/src/framework.ts';
import { duplicateCandidates, pairProblem, PAIR_PROBLEM_TEXT, unratedAcrossPair } from '../../../packages/shared/src/official.ts';
import type { PairObservation, PlaceKey } from '../../../packages/shared/src/official.ts';
import type { AdminConfig } from '../../../packages/shared/src/config.ts';
import { displayDate, localDateInZone } from '../../../packages/shared/src/dates.ts';
import type { FacilitiesPut } from '../../../packages/shared/src/admin-validation.ts';
import type { QueueKind } from '../../../packages/shared/src/admin-validation.ts';
import { decodeCursor, encodeCursor } from '../../../packages/shared/src/admin-validation.ts';
import { retryBusy } from '../../../packages/shared/src/db.ts';
import { receiptFor } from '../../../packages/shared/src/intake.ts';
import { hasRole } from '../../../packages/shared/src/staff.ts';
import type { ReasonCode, Staff } from '../../../packages/shared/src/staff.ts';
import { makeOfficialObservationSchema, validate } from '../../../packages/shared/src/validation.ts';
import type { FieldErrors } from '../../../packages/shared/src/validation.ts';

export interface Ctx {
  db: D1Database;
  staff: Staff;
  config: AdminConfig;
  now: Date;
}

export type Failure = { ok: false; status: 400 | 403 | 404 | 409 | 422; code: string; message: string; fields?: FieldErrors };
export type Done = { ok: true; data: { id: string; version: number; status: string } & Record<string, unknown> };
export type Outcome = Done | Failure;

const fail = (status: Failure['status'], code: string, message: string, fields?: FieldErrors): Failure => ({ ok: false, status, code, message, ...(fields ? { fields } : {}) });
export const STALE = fail(409, 'STALE', 'Someone else changed this while you were looking. Reload the page to see the latest and try again.');
const FORBIDDEN = fail(403, 'FORBIDDEN', 'You do not have permission to do that.');
const NOT_FOUND = fail(404, 'NOT_FOUND', 'Not found.');
export const MAX_PUBLISHED = 250;

const stamp = (c: Ctx): string => c.now.toISOString();

/** Audit INSERT ... SELECT: writes a row only if the target carries this operation (the compare-and-set winner). */
function audit(c: Ctx, table: 'observations' | 'suggestions' | 'corrections' | 'locations' | 'intake_settings', entityType: string, entityId: string, action: string, reason: ReasonCode | 'none', op: string): D1PreparedStatement {
  return c.db
    .prepare(
      `INSERT INTO moderation_log (entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version, operation_id)
       SELECT ?, CAST(id AS TEXT), ?, ?, ?, ?, version, ? FROM ${table} WHERE id = ? AND last_operation_id = ?`,
    )
    .bind(entityType, action, c.staff.id, reason, stamp(c), op, entityId, op);
}

async function won(c: Ctx, statements: D1PreparedStatement[], primary = 0): Promise<boolean> {
  const results = await retryBusy(() => c.db.batch(statements));
  return (results[primary]?.meta.changes ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

export interface QueueItem {
  id: string;
  kind: QueueKind;
  version: number;
  status: string;
  created_at: string;
  title: string;
  summary: string;
  location_id: string | null;
  source?: string;
}

export interface QueueCounts {
  observations: number;
  official: number;
  suggestions: number;
  corrections: number;
}

export async function queueCounts(c: Ctx): Promise<QueueCounts> {
  const one = async (sql: string, ...binds: unknown[]): Promise<number> => Number((await c.db.prepare(sql).bind(...binds).first<{ n: number }>())?.n ?? 0);
  return {
    observations: await one("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending' AND source = 'community'"),
    official: await one("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending' AND source = 'official'"),
    suggestions: await one("SELECT COUNT(*) AS n FROM suggestions WHERE status = 'pending'"),
    corrections: await one("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'"),
  };
}

const RATING_LIST = CATEGORY_IDS.map((id) => `o.${id}`).join(', ');

/** 25 a page, at most 50, stable cursor on (created_at, id). Assessors see only their own pending official records. */
export async function listQueue(c: Ctx, kind: QueueKind, status: string, cursorToken: string | null, limitWanted: number): Promise<Failure | { ok: true; items: QueueItem[]; next: string | null; total: number }> {
  const moderator = hasRole(c.staff, 'moderator');
  if (!moderator && !(kind === 'observation' && hasRole(c.staff, 'assessor'))) return FORBIDDEN;
  if (!['pending', 'approved', 'rejected', 'withdrawn'].includes(status)) return fail(400, 'BAD_REQUEST', 'Choose a status.');
  const limit = Math.min(Math.max(1, Math.trunc(limitWanted) || 25), 50);
  let after: (string | number)[] | null = null;
  if (cursorToken !== null && cursorToken !== '') {
    after = decodeCursor(cursorToken, ['string', 'string']);
    if (!after) return fail(400, 'BAD_CURSOR', 'That page reference is not valid.');
  }
  const table = kind === 'observation' ? 'observations' : kind === 'suggestion' ? 'suggestions' : 'corrections';
  const own = !moderator ? " AND source = 'official' AND assessor_id = ?" : '';
  const ownBind = !moderator ? [c.staff.id] : [];
  const paging = after ? ' AND (created_at, id) > (?, ?)' : '';
  const pageBinds = after ? [after[0], after[1]] : [];
  const total = Number((await c.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE status = ?${own}`).bind(status, ...ownBind).first<{ n: number }>())?.n ?? 0);

  let rows: Record<string, unknown>[];
  if (kind === 'observation') {
    rows = (await c.db
      .prepare(
        `SELECT o.id, o.version, o.status, o.created_at, o.source, o.location_id, o.visit_date, o.time_band, o.mode, l.name AS location_name, ${RATING_LIST}
         FROM observations o JOIN locations l ON l.id = o.location_id
         WHERE o.status = ?${own.replaceAll('source', 'o.source').replaceAll('assessor_id', 'o.assessor_id')}${paging.replace('(created_at, id)', '(o.created_at, o.id)')}
         ORDER BY o.created_at, o.id LIMIT ?`,
      )
      .bind(status, ...ownBind, ...pageBinds, limit + 1)
      .all<Record<string, unknown>>()).results;
  } else if (kind === 'suggestion') {
    rows = (await c.db
      .prepare(`SELECT id, version, status, created_at, name, address, category FROM suggestions WHERE status = ?${paging} ORDER BY created_at, id LIMIT ?`)
      .bind(status, ...pageBinds, limit + 1)
      .all<Record<string, unknown>>()).results;
  } else {
    rows = (await c.db
      .prepare(
        `SELECT k.id, k.version, k.status, k.created_at, k.field, k.location_id, l.name AS location_name FROM corrections k JOIN locations l ON l.id = k.location_id
         WHERE k.status = ?${paging.replace('(created_at, id)', '(k.created_at, k.id)')} ORDER BY k.created_at, k.id LIMIT ?`,
      )
      .bind(status, ...pageBinds, limit + 1)
      .all<Record<string, unknown>>()).results;
  }
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  const items = page.map((r): QueueItem => {
    const base = { id: String(r['id']), kind, version: Number(r['version']), status: String(r['status']), created_at: String(r['created_at']) };
    if (kind === 'observation') {
      const ratedCount = CATEGORY_IDS.filter((k) => r[k] !== null && r[k] !== undefined).length;
      return { ...base, title: String(r['location_name']), summary: `Visited ${displayDate(String(r['visit_date']))}, ${String(r['time_band'])}. ${ratedCount} of 8 characteristics rated. Reference ${receiptFor(String(r['id']))}`, location_id: String(r['location_id']), source: String(r['source']) };
    }
    if (kind === 'suggestion') return { ...base, title: String(r['name']), summary: `${String(r['address'])} (${String(r['category'])})`, location_id: null };
    return { ...base, title: String(r['location_name']), summary: `About: ${String(r['field'])}`, location_id: String(r['location_id']) };
  });
  const last = page[page.length - 1];
  return { ok: true, items, next: more && last ? encodeCursor([String(last['created_at']), String(last['id'])]) : null, total };
}

export interface LocationRow {
  id: string;
  name: string;
  address: string;
  category: string;
  longitude: number | null;
  latitude: number | null;
  status: string;
  verification: string;
  operational_status: string;
  public_summary: string;
  refuge_status: string;
  refuge_note: string;
  refuge_verified_on: string | null;
  official_approval_at: string | null;
  official_obs_1: string | null;
  official_obs_2: string | null;
  updated_at: string;
  version: number;
}
const LOCATION_COLUMNS =
  'id, name, address, category, longitude, latitude, status, verification, operational_status, public_summary, refuge_status, refuge_note, refuge_verified_on, official_approval_at, official_obs_1, official_obs_2, updated_at, version';

export async function listLocations(c: Ctx, status: string | null): Promise<(LocationRow & { pending: number })[]> {
  const where = status ? 'WHERE l.status = ?' : '';
  const binds = status ? [status] : [];
  return (await c.db
    .prepare(
      `SELECT ${LOCATION_COLUMNS.split(', ').map((x) => `l.${x}`).join(', ')},
         (SELECT COUNT(*) FROM observations o WHERE o.location_id = l.id AND o.status = 'pending') AS pending
       FROM locations l ${where} ORDER BY l.name, l.id LIMIT 500`,
    )
    .bind(...binds)
    .all<LocationRow & { pending: number }>()).results;
}

export async function getLocation(c: Ctx, id: string): Promise<LocationRow | null> {
  return c.db.prepare(`SELECT ${LOCATION_COLUMNS} FROM locations WHERE id = ?`).bind(id).first<LocationRow>();
}

export interface FacilityRowAdmin {
  facility: FacilityId;
  status: string;
  detail: string;
  verified_on: string | null;
  source_note: string | null;
}

export async function getFacilities(c: Ctx, id: string): Promise<FacilityRowAdmin[]> {
  const rows = (await c.db.prepare('SELECT facility, status, detail, verified_on, source_note FROM facilities WHERE location_id = ?').bind(id).all<FacilityRowAdmin>()).results;
  return FACILITY_IDS.map((f) => rows.find((r) => r.facility === f) ?? { facility: f, status: 'unknown', detail: '', verified_on: null, source_note: null });
}

export interface ObservationRow {
  id: string;
  location_id: string;
  source: 'community' | 'official';
  framework_version: string;
  visit_date: string;
  time_band: string;
  weather: string;
  unusual_conditions: string;
  mode: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  assessor_id: string | null;
  reviewer_id: string | null;
  reviewed_at: string | null;
  public_note: string;
  general_note: string;
  notes_json: string;
  facilities_json: string;
  created_at: string;
  version: number;
}
const OBSERVATION_COLUMNS = `id, location_id, source, framework_version, visit_date, time_band, weather, unusual_conditions, mode, status, assessor_id, reviewer_id, reviewed_at, public_note, general_note, notes_json, facilities_json, created_at, version, ${CATEGORY_IDS.join(', ')}`;

export async function getObservation(c: Ctx, id: string): Promise<(ObservationRow & Ratings) | null> {
  return c.db.prepare(`SELECT ${OBSERVATION_COLUMNS} FROM observations WHERE id = ?`).bind(id).first<ObservationRow & Ratings>();
}

/** Assessors may read only their own official records; everything else needs the moderator role. */
export function canSeeObservation(c: Ctx, o: Pick<ObservationRow, 'source' | 'assessor_id'>): boolean {
  return hasRole(c.staff, 'moderator') || (hasRole(c.staff, 'assessor') && o.source === 'official' && o.assessor_id === c.staff.id);
}

export async function listOfficialForLocation(c: Ctx, locationId: string): Promise<(ObservationRow & Ratings)[]> {
  return (await c.db
    .prepare(`SELECT ${OBSERVATION_COLUMNS} FROM observations WHERE location_id = ? AND source = 'official' AND status IN ('pending', 'approved') ORDER BY visit_date DESC, id LIMIT 60`)
    .bind(locationId)
    .all<ObservationRow & Ratings>()).results;
}

export async function observationContext(c: Ctx, o: ObservationRow): Promise<{ approvedCommunity: number; approvedOfficial: number; sameDay: number }> {
  const n = async (sql: string, ...b: unknown[]): Promise<number> => Number((await c.db.prepare(sql).bind(...b).first<{ n: number }>())?.n ?? 0);
  return {
    approvedCommunity: await n("SELECT COUNT(*) AS n FROM observations WHERE location_id = ? AND source = 'community' AND status = 'approved' AND framework_version = ?", o.location_id, FRAMEWORK_VERSION),
    approvedOfficial: await n("SELECT COUNT(*) AS n FROM observations WHERE location_id = ? AND source = 'official' AND status = 'approved' AND framework_version = ?", o.location_id, FRAMEWORK_VERSION),
    sameDay: await n("SELECT COUNT(*) AS n FROM observations WHERE location_id = ? AND source = ? AND visit_date = ? AND id <> ? AND status IN ('pending', 'approved')", o.location_id, o.source, o.visit_date, o.id),
  };
}

export interface SuggestionRow {
  id: string;
  name: string;
  address: string;
  category: string;
  longitude: number | null;
  latitude: number | null;
  note: string;
  status: string;
  resulting_location_id: string | null;
  created_at: string;
  version: number;
}
export async function getSuggestion(c: Ctx, id: string): Promise<SuggestionRow | null> {
  return c.db.prepare('SELECT id, name, address, category, longitude, latitude, note, status, resulting_location_id, created_at, version FROM suggestions WHERE id = ?').bind(id).first<SuggestionRow>();
}

export async function suggestionDuplicates(c: Ctx, s: SuggestionRow) {
  const existing = (await c.db.prepare("SELECT id, name, address, category, latitude, longitude FROM locations WHERE status <> 'archived' LIMIT 1000").all<PlaceKey>()).results;
  return duplicateCandidates({ name: s.name, address: s.address, category: s.category, latitude: s.latitude, longitude: s.longitude }, existing);
}

export interface CorrectionRow {
  id: string;
  location_id: string;
  field: string;
  note: string;
  status: string;
  created_at: string;
  version: number;
}
export async function getCorrection(c: Ctx, id: string): Promise<(CorrectionRow & { location_name: string }) | null> {
  return c.db
    .prepare('SELECT k.id, k.location_id, k.field, k.note, k.status, k.created_at, k.version, l.name AS location_name FROM corrections k JOIN locations l ON l.id = k.location_id WHERE k.id = ?')
    .bind(id)
    .first<CorrectionRow & { location_name: string }>();
}

export async function listAudit(c: Ctx, cursorToken: string | null, limitWanted: number): Promise<Failure | { ok: true; items: Record<string, unknown>[]; next: string | null }> {
  const limit = Math.min(Math.max(1, Math.trunc(limitWanted) || 50), 100);
  let before = Number.MAX_SAFE_INTEGER;
  if (cursorToken) {
    const d = decodeCursor(cursorToken, ['number']);
    if (!d) return fail(400, 'BAD_CURSOR', 'That page reference is not valid.');
    before = d[0] as number;
  }
  const rows = (await c.db
    .prepare('SELECT id, entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version FROM moderation_log WHERE id < ? ORDER BY id DESC LIMIT ?')
    .bind(before, limit + 1)
    .all<Record<string, unknown>>()).results;
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return { ok: true, items: page, next: more && last ? encodeCursor([Number(last['id'])]) : null };
}

export async function getSettings(c: Ctx): Promise<{ paused: boolean; version: number; updated_at: string }> {
  const r = await c.db.prepare('SELECT paused, version, updated_at FROM intake_settings WHERE id = 1').first<{ paused: number; version: number; updated_at: string }>();
  return { paused: (r?.paused ?? 1) === 1, version: r?.version ?? 1, updated_at: r?.updated_at ?? '' };
}

// ---------------------------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------------------------

const need = (c: Ctx, role: 'moderator' | 'assessor'): Failure | null => (hasRole(c.staff, role) ? null : FORBIDDEN);

export interface LocationInput {
  name: string;
  address: string;
  category: string;
  coordinates: { longitude: number; latitude: number } | null;
  public_summary: string;
}

/** A new DRAFT place with its nine facility rows ("not confirmed"). Nothing is published by creating it. */
export async function createLocation(c: Ctx, input: LocationInput): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const id = crypto.randomUUID();
  const op = crypto.randomUUID();
  const t = stamp(c);
  const statements = [
    c.db
      .prepare(
        `INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, operational_status, public_summary, refuge_status, created_at, updated_at, version, last_operation_id)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', 'community', 'unknown', ?, 'unknown', ?, ?, 1, ?)`,
      )
      .bind(id, input.name, input.address, input.category, input.coordinates?.longitude ?? null, input.coordinates?.latitude ?? null, input.public_summary, t, t, op),
    ...FACILITY_IDS.map((f) => c.db.prepare("INSERT INTO facilities (location_id, facility, status, detail) VALUES (?, ?, 'unknown', '')").bind(id, f)),
    audit(c, 'locations', 'location', id, 'create_draft', 'none', op),
  ];
  await retryBusy(() => c.db.batch(statements));
  return { ok: true, data: { id, version: 1, status: 'draft' } };
}

export interface LocationPatch {
  expected_version: number;
  name?: string;
  address?: string;
  category?: string;
  coordinates?: { longitude: number; latitude: number };
  public_summary?: string;
  operational_status?: string;
  refuge_status?: string;
  refuge_note?: string;
  refuge_verified_on?: string | null;
  reason_code: ReasonCode;
}

/**
 * Edit the whitelisted fields. A change that could make an OFFICIAL place wrong (it moved, or it is a different kind of
 * place) invalidates the official approval in the same statement: the place goes back to draft, never silently stays official.
 */
export async function patchLocation(c: Ctx, id: string, p: LocationPatch): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const cur = await getLocation(c, id);
  if (!cur) return NOT_FOUND;
  if (cur.status === 'archived') return fail(409, 'ARCHIVED', 'This place is archived and cannot be edited.');
  if (cur.version !== p.expected_version) return STALE;
  const moved = p.coordinates !== undefined && (p.coordinates.longitude !== cur.longitude || p.coordinates.latitude !== cur.latitude);
  const retyped = p.category !== undefined && p.category !== cur.category;
  const invalidate = cur.verification === 'official' && (moved || retyped);
  const op = crypto.randomUUID();
  const t = stamp(c);
  const next = {
    name: p.name ?? cur.name,
    address: p.address ?? cur.address,
    category: p.category ?? cur.category,
    longitude: p.coordinates ? p.coordinates.longitude : cur.longitude,
    latitude: p.coordinates ? p.coordinates.latitude : cur.latitude,
    summary: p.public_summary ?? cur.public_summary,
    operational: p.operational_status ?? cur.operational_status,
    refuge: p.refuge_status ?? cur.refuge_status,
    refugeNote: p.refuge_note ?? cur.refuge_note,
    refugeOn: p.refuge_verified_on === undefined ? cur.refuge_verified_on : p.refuge_verified_on,
  };
  const statements = [
    c.db
      .prepare(
        `UPDATE locations SET name = ?, address = ?, category = ?, longitude = ?, latitude = ?, public_summary = ?, operational_status = ?, refuge_status = ?, refuge_note = ?, refuge_verified_on = ?,
           status = CASE WHEN ? = 1 THEN 'draft' ELSE status END,
           verification = CASE WHEN ? = 1 THEN 'community' ELSE verification END,
           official_approval_by = CASE WHEN ? = 1 THEN NULL ELSE official_approval_by END, official_approval_at = CASE WHEN ? = 1 THEN NULL ELSE official_approval_at END,
           official_approval_note = CASE WHEN ? = 1 THEN NULL ELSE official_approval_note END, official_obs_1 = CASE WHEN ? = 1 THEN NULL ELSE official_obs_1 END, official_obs_2 = CASE WHEN ? = 1 THEN NULL ELSE official_obs_2 END,
           updated_at = ?, version = version + 1, last_operation_id = ?
         WHERE id = ? AND version = ? AND status <> 'archived'`,
      )
      .bind(next.name, next.address, next.category, next.longitude, next.latitude, next.summary, next.operational, next.refuge, next.refugeNote, next.refugeOn, ...Array(7).fill(invalidate ? 1 : 0), t, op, id, p.expected_version),
    audit(c, 'locations', 'location', id, 'update', p.reason_code, op),
    ...(invalidate ? [c.db.prepare(`INSERT INTO moderation_log (entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version, operation_id) SELECT 'location', id, 'invalidate_official', ?, ?, ?, version, ? FROM locations WHERE id = ? AND last_operation_id = ?`).bind(c.staff.id, p.reason_code, t, op, id, op)] : []),
  ];
  if (!(await won(c, statements))) return STALE;
  return { ok: true, data: { id, version: p.expected_version + 1, status: invalidate ? 'draft' : cur.status, official_invalidated: invalidate } };
}

/** All nine facilities (and optionally the quiet space) in ONE batch: the location's version is the compare-and-set. */
export async function putFacilities(c: Ctx, id: string, p: FacilitiesPut): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const cur = await getLocation(c, id);
  if (!cur) return NOT_FOUND;
  if (cur.status === 'archived') return fail(409, 'ARCHIVED', 'This place is archived and cannot be edited.');
  if (cur.version !== p.expected_version) return STALE;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const refuge = p.refuge ?? { status: cur.refuge_status, note: cur.refuge_note, verified_on: cur.refuge_verified_on };
  const mine = 'EXISTS (SELECT 1 FROM locations WHERE id = ? AND last_operation_id = ?)';
  const statements = [
    c.db
      .prepare('UPDATE locations SET refuge_status = ?, refuge_note = ?, refuge_verified_on = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND version = ? AND status <> \'archived\'')
      .bind(refuge.status, refuge.note, refuge.verified_on, t, op, id, p.expected_version),
    ...FACILITY_IDS.map((f) => {
      const v = p.facilities[f];
      return c.db
        .prepare(
          `INSERT INTO facilities (location_id, facility, status, detail, verified_on, source_note) SELECT ?, ?, ?, ?, ?, ? WHERE ${mine}
           ON CONFLICT(location_id, facility) DO UPDATE SET status = excluded.status, detail = excluded.detail, verified_on = excluded.verified_on, source_note = excluded.source_note`,
        )
        .bind(id, f, v.status, v.detail, v.verified_on, v.source_note, id, op);
    }),
    audit(c, 'locations', 'facility', id, 'update_facilities', p.reason_code, op),
  ];
  if (!(await won(c, statements))) return STALE;
  return { ok: true, data: { id, version: p.expected_version + 1, status: cur.status } };
}

export interface PublicationInput {
  expected_version: number;
  action: 'publish_community' | 'publish_official' | 'unpublish' | 'archive';
  reason_code: ReasonCode;
  confirm_verified?: boolean | undefined;
  observation_ids?: string[] | undefined;
  partner_approval_confirmed?: boolean | undefined;
  partner_reference?: string | undefined;
  exception_reason?: string | undefined;
}

export async function changePublication(c: Ctx, id: string, p: PublicationInput): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const cur = await getLocation(c, id);
  if (!cur) return NOT_FOUND;
  if (cur.version !== p.expected_version) return STALE;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const room = `(status = 'published' OR (SELECT COUNT(*) FROM locations WHERE status = 'published') < ${MAX_PUBLISHED})`;
  const facilitiesComplete = '(SELECT COUNT(*) FROM facilities f WHERE f.location_id = locations.id) = 9';
  let primary: D1PreparedStatement;
  let after = 'published';

  if (p.action === 'archive') {
    if (cur.status === 'archived') return fail(409, 'ARCHIVED', 'This place is already archived.');
    after = 'archived';
    primary = c.db.prepare("UPDATE locations SET status = 'archived', updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND version = ? AND status IN ('draft', 'published')").bind(t, op, id, p.expected_version);
  } else if (p.action === 'unpublish') {
    if (cur.status !== 'published') return fail(409, 'NOT_PUBLISHED', 'This place is not published.');
    after = 'draft';
    primary = c.db.prepare("UPDATE locations SET status = 'draft', updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND version = ? AND status = 'published'").bind(t, op, id, p.expected_version);
  } else if (p.action === 'publish_community') {
    if (!c.config.flags.communityLocations) return fail(409, 'FLAG_OFF', 'Publishing places that have not been officially assessed is not switched on.');
    if (p.confirm_verified !== true) return fail(422, 'CONFIRM_REQUIRED', 'Confirm that the place, its address and its position have been checked and that it is open to the public.', { confirm_verified: 'Tick to confirm.' });
    if (cur.status !== 'draft' || cur.verification !== 'community') return fail(409, 'WRONG_STATE', 'Only a draft place that is not officially assessed can be published this way.');
    if (cur.longitude === null || cur.latitude === null) return fail(422, 'NEEDS_COORDINATES', 'Add the position of the place first.');
    primary = c.db
      .prepare(`UPDATE locations SET status = 'published', updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND version = ? AND status = 'draft' AND verification = 'community' AND longitude IS NOT NULL AND latitude IS NOT NULL AND ${facilitiesComplete} AND ${room}`)
      .bind(t, op, id, p.expected_version);
  } else {
    // publish_official: both assessments are re-checked IN SQL at write time, not just here.
    const ids = p.observation_ids ?? [];
    const [a, b] = await Promise.all(ids.map((x) => getObservation(c, x)));
    const asPair = (o: (ObservationRow & Ratings) | null | undefined): PairObservation | undefined =>
      o ? { id: o.id, location_id: o.location_id, source: o.source, status: o.status, framework_version: o.framework_version, visit_date: o.visit_date, time_band: o.time_band as PairObservation['time_band'], assessor_id: o.assessor_id, reviewer_id: o.reviewer_id, ratings: Object.fromEntries(CATEGORY_IDS.map((k) => [k, o[k]])) as Ratings } : undefined;
    const problem = pairProblem(asPair(a), asPair(b), id, c.staff.id);
    if (problem) return fail(problem === 'publisher_is_assessor' ? 403 : 422, problem.toUpperCase(), PAIR_PROBLEM_TEXT[problem], { observation_ids: PAIR_PROBLEM_TEXT[problem] });
    if (p.partner_approval_confirmed !== true || !p.partner_reference) return fail(422, 'PARTNER_APPROVAL_REQUIRED', 'Record the partner\'s approval and its reference.', { partner_reference: 'Enter the partner\'s reference.' });
    const pa = asPair(a) as PairObservation;
    const pb = asPair(b) as PairObservation;
    const unrated = unratedAcrossPair(pa, pb);
    if (unrated.length > 0 && !p.exception_reason) return fail(422, 'EXCEPTION_REQUIRED', 'Some characteristics were not rated in either assessment. Say why that is acceptable.', { exception_reason: 'Explain why this is acceptable.' });
    if (cur.status === 'archived') return fail(409, 'ARCHIVED', 'This place is archived.');
    if (cur.longitude === null || cur.latitude === null) return fail(422, 'NEEDS_COORDINATES', 'Add the position of the place first.');
    const note = JSON.stringify({ v: 1, partner_reference: p.partner_reference, exception_reason: unrated.length > 0 ? (p.exception_reason ?? null) : null });
    primary = c.db
      .prepare(
        `UPDATE locations SET status = 'published', verification = 'official', official_obs_1 = ?, official_obs_2 = ?, official_approval_by = ?, official_approval_at = ?, official_approval_note = ?,
           updated_at = ?, version = version + 1, last_operation_id = ?
         WHERE id = ? AND version = ? AND status IN ('draft', 'published') AND longitude IS NOT NULL AND latitude IS NOT NULL AND ${facilitiesComplete} AND ${room}
           AND (SELECT COUNT(*) FROM observations x JOIN observations y ON x.id = ? AND y.id = ?
                WHERE x.location_id = locations.id AND y.location_id = locations.id AND x.source = 'official' AND y.source = 'official'
                  AND x.status = 'approved' AND y.status = 'approved' AND x.framework_version = ? AND y.framework_version = ?
                  AND x.visit_date <> y.visit_date AND x.time_band <> y.time_band AND x.time_band <> 'unknown' AND y.time_band <> 'unknown'
                  AND x.assessor_id <> ? AND y.assessor_id <> ?) = 1`,
      )
      .bind(pa.id, pb.id, c.staff.id, t, note, t, op, id, p.expected_version, pa.id, pb.id, FRAMEWORK_VERSION, FRAMEWORK_VERSION, c.staff.id, c.staff.id);
  }
  if (!(await won(c, [primary, audit(c, 'locations', 'location', id, p.action, p.reason_code, op)]))) {
    return fail(409, 'STALE', p.action.startsWith('publish') ? 'This place changed, or it no longer meets the conditions for publishing. Reload and check it.' : STALE.message);
  }
  return { ok: true, data: { id, version: p.expected_version + 1, status: after } };
}

export interface DecisionInput {
  expected_version: number;
  decision: 'approve' | 'reject';
  reason_code: ReasonCode;
  public_note?: string | undefined;
  place?: { name: string; address: string; category: string; coordinates: { longitude: number; latitude: number } | null } | undefined;
  existing_location_id?: string | undefined;
}

/** Approve or reject a pending contribution or official assessment. Approval is what makes it count in the public profile. */
export async function decideObservation(c: Ctx, id: string, d: DecisionInput): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const o = await getObservation(c, id);
  if (!o) return NOT_FOUND;
  if (o.status !== 'pending' || o.version !== d.expected_version) return STALE;
  // Nobody approves their own assessment (also a database CHECK); reviewed here so the person gets a clear answer, not a 409.
  if (o.source === 'official' && o.assessor_id === c.staff.id) return fail(403, 'SELF_REVIEW', 'You carried out this assessment, so someone else must review it.');
  const approve = d.decision === 'approve';
  const status = approve ? 'approved' : 'rejected';
  const op = crypto.randomUUID();
  const t = stamp(c);
  const publicNote = o.source === 'official' && approve ? (d.public_note ?? '') : '';
  const primary = c.db
    .prepare(
      `UPDATE observations SET status = ?, reviewer_id = ?, reviewed_at = ?, review_reason = ?, public_note = ?, updated_at = ?, version = version + 1, last_operation_id = ?
       WHERE id = ? AND status = 'pending' AND version = ?
         AND (assessor_id IS NULL OR assessor_id <> ?)
         AND (? = 0 OR EXISTS (SELECT 1 FROM locations l WHERE l.id = observations.location_id AND (observations.source = 'official' AND l.status <> 'archived' OR observations.source = 'community' AND l.status = 'published')))`,
    )
    .bind(status, c.staff.id, t, d.reason_code, publicNote, t, op, id, d.expected_version, c.staff.id, approve ? 1 : 0);
  if (!(await won(c, [primary, audit(c, 'observations', 'observation', id, d.decision, d.reason_code, op)]))) {
    if (approve && o.source === 'community') {
      const l = await getLocation(c, o.location_id);
      if (l && l.status !== 'published') return fail(409, 'NOT_PUBLISHED', 'This place is not published any more, so the contribution cannot be approved. You can reject it.');
    }
    return STALE;
  }
  return { ok: true, data: { id, version: d.expected_version + 1, status } };
}

/** Withdraw an APPROVED observation (removes it from every summary). If it was one of a place's two qualifying assessments, the place is demoted in the same batch. */
export async function withdrawObservation(c: Ctx, id: string, p: { expected_version: number; reason_code: ReasonCode }): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const o = await getObservation(c, id);
  if (!o) return NOT_FOUND;
  if (o.status !== 'approved' || o.version !== p.expected_version) return STALE;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const statements = [
    c.db.prepare("UPDATE observations SET status = 'withdrawn', review_reason = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND status = 'approved' AND version = ?").bind(p.reason_code, t, op, id, p.expected_version),
    // Demote only if THIS operation won and the observation was part of the qualifying pair: draft, community, approval cleared.
    c.db
      .prepare(
        `UPDATE locations SET status = 'draft', verification = 'community', official_approval_by = NULL, official_approval_at = NULL, official_approval_note = NULL, official_obs_1 = NULL, official_obs_2 = NULL,
           updated_at = ?, version = version + 1, last_operation_id = ?
         WHERE (official_obs_1 = ? OR official_obs_2 = ?) AND EXISTS (SELECT 1 FROM observations WHERE id = ? AND last_operation_id = ?)`,
      )
      .bind(t, op, id, id, id, op),
    audit(c, 'observations', 'observation', id, 'withdraw', p.reason_code, op),
    c.db.prepare(`INSERT INTO moderation_log (entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version, operation_id) SELECT 'location', id, 'demote', ?, ?, ?, version, ? FROM locations WHERE last_operation_id = ? AND id = ?`).bind(c.staff.id, p.reason_code, t, op, op, o.location_id),
  ];
  if (!(await won(c, statements))) return STALE;
  return { ok: true, data: { id, version: p.expected_version + 1, status: 'withdrawn' } };
}

/**
 * Approve a suggestion: ONE batch inserts a draft place (only if this suggestion is still pending at this version), links it,
 * adds the nine facility rows and audits. Two moderators approving at once: the second batch sees an approved suggestion, so
 * it inserts nothing and no orphan draft can exist. Or resolve it to an existing place the suggestion duplicates.
 */
export async function decideSuggestion(c: Ctx, id: string, d: DecisionInput): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const s = await getSuggestion(c, id);
  if (!s) return NOT_FOUND;
  if (s.status !== 'pending' || s.version !== d.expected_version) return STALE;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const mine = 'EXISTS (SELECT 1 FROM suggestions WHERE id = ? AND last_operation_id = ?)';

  if (d.decision === 'reject') {
    const won1 = await won(c, [
      c.db.prepare("UPDATE suggestions SET status = 'rejected', reviewer_id = ?, reviewed_at = ?, review_reason = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND status = 'pending' AND version = ?").bind(c.staff.id, t, d.reason_code, t, op, id, d.expected_version),
      audit(c, 'suggestions', 'suggestion', id, 'reject', d.reason_code, op),
    ]);
    return won1 ? { ok: true, data: { id, version: d.expected_version + 1, status: 'rejected' } } : STALE;
  }

  if (d.existing_location_id) {
    const target = await getLocation(c, d.existing_location_id);
    if (!target || target.status === 'archived') return fail(422, 'BAD_TARGET', 'Choose a place that exists and is not archived.', { existing_location_id: 'Choose a place from the list.' });
    const won2 = await won(c, [
      c.db
        .prepare("UPDATE suggestions SET status = 'approved', resulting_location_id = ?, reviewer_id = ?, reviewed_at = ?, review_reason = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND status = 'pending' AND version = ? AND EXISTS (SELECT 1 FROM locations WHERE id = ? AND status <> 'archived')")
        .bind(d.existing_location_id, c.staff.id, t, d.reason_code, t, op, id, d.expected_version, d.existing_location_id),
      audit(c, 'suggestions', 'suggestion', id, 'approve_existing', d.reason_code, op),
    ]);
    return won2 ? { ok: true, data: { id, version: d.expected_version + 1, status: 'approved', location_id: d.existing_location_id } } : STALE;
  }

  const place = d.place ?? { name: s.name, address: s.address, category: s.category, coordinates: s.longitude !== null && s.latitude !== null ? { longitude: s.longitude, latitude: s.latitude } : null };
  const newId = crypto.randomUUID();
  const statements = [
    c.db
      .prepare(
        `INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, operational_status, public_summary, refuge_status, created_at, updated_at, version, last_operation_id)
         SELECT ?, ?, ?, ?, ?, ?, 'draft', 'community', 'unknown', '', 'unknown', ?, ?, 1, ? WHERE EXISTS (SELECT 1 FROM suggestions WHERE id = ? AND status = 'pending' AND version = ?)`,
      )
      .bind(newId, place.name, place.address, place.category, place.coordinates?.longitude ?? null, place.coordinates?.latitude ?? null, t, t, op, id, d.expected_version),
    c.db
      .prepare("UPDATE suggestions SET status = 'approved', resulting_location_id = ?, reviewer_id = ?, reviewed_at = ?, review_reason = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND status = 'pending' AND version = ? AND EXISTS (SELECT 1 FROM locations WHERE id = ?)")
      .bind(newId, c.staff.id, t, d.reason_code, t, op, id, d.expected_version, newId),
    ...FACILITY_IDS.map((f) => c.db.prepare(`INSERT INTO facilities (location_id, facility, status, detail) SELECT ?, ?, 'unknown', '' WHERE ${mine}`).bind(newId, f, id, op)),
    audit(c, 'suggestions', 'suggestion', id, 'approve', d.reason_code, op),
    c.db.prepare("INSERT INTO moderation_log (entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version, operation_id) SELECT 'location', id, 'create_draft', ?, ?, ?, version, ? FROM locations WHERE id = ? AND last_operation_id = ?").bind(c.staff.id, d.reason_code, t, op, newId, op),
    // Belt and braces: a draft that somehow lost the link is removed in the same transaction, so no orphan can survive.
    c.db.prepare('DELETE FROM locations WHERE id = ? AND NOT EXISTS (SELECT 1 FROM suggestions WHERE resulting_location_id = ?)').bind(newId, newId),
  ];
  const results = await retryBusy(() => c.db.batch(statements));
  if ((results[1]?.meta.changes ?? 0) === 0) return STALE;
  return { ok: true, data: { id, version: d.expected_version + 1, status: 'approved', location_id: newId } };
}

/** A correction is never applied automatically: "approve" means reviewed and resolved; factual edits are separate, audited updates. */
export async function decideCorrection(c: Ctx, id: string, d: DecisionInput): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const k = await getCorrection(c, id);
  if (!k) return NOT_FOUND;
  if (k.status !== 'pending' || k.version !== d.expected_version) return STALE;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const status = d.decision === 'approve' ? 'approved' : 'rejected';
  const ok = await won(c, [
    c.db.prepare("UPDATE corrections SET status = ?, reviewer_id = ?, reviewed_at = ?, review_reason = ?, updated_at = ?, version = version + 1, last_operation_id = ? WHERE id = ? AND status = 'pending' AND version = ?").bind(status, c.staff.id, t, d.reason_code, t, op, id, d.expected_version),
    audit(c, 'corrections', 'correction', id, d.decision, d.reason_code, op),
  ]);
  return ok ? { ok: true, data: { id, version: d.expected_version + 1, status } } : STALE;
}

/** An assessor records an official assessment: PENDING until a different person reviews it. The actor is the verified subject. */
export async function createOfficialObservation(c: Ctx, locationId: string, body: unknown): Promise<Outcome> {
  const denied = need(c, 'assessor');
  if (denied) return denied;
  const loc = await getLocation(c, locationId);
  if (!loc || loc.status === 'archived') return NOT_FOUND;
  const today = localDateInZone(c.now, c.config.city.timeZone);
  const parsed = validate(makeOfficialObservationSchema({ today, bounds: c.config.city.bounds }), body);
  if (!parsed.ok) return fail(422, 'VALIDATION_ERROR', 'Check the highlighted fields.', parsed.fields);
  const v = parsed.data;
  const id = crypto.randomUUID();
  const op = crypto.randomUUID();
  const t = stamp(c);
  const ratings = v.ratings as Record<CategoryId, number | null>;
  const hash = await payloadHash('contribution', locationId, { ...v, assessor: c.staff.id });
  const statements = [
    c.db
      .prepare(
        `INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, weather, unusual_conditions, ${CATEGORY_IDS.join(', ')},
           notes_json, facilities_json, general_note, mode, status, assessor_id, payload_hash, created_at, updated_at, version, last_operation_id)
         VALUES (?, ?, 'official', ?, ?, ?, ?, ?, ${CATEGORY_IDS.map(() => '?').join(', ')}, ?, ?, ?, 'detailed', 'pending', ?, ?, ?, ?, 1, ?)`,
      )
      .bind(id, locationId, v.framework_version, v.visit_date, v.time_band, v.weather, v.unusual_conditions, ...CATEGORY_IDS.map((k) => ratings[k]), JSON.stringify({ ...v.notes, _environment: v.environment }), JSON.stringify(v.facilities), v.general_note, c.staff.id, hash, t, t, op),
    audit(c, 'observations', 'observation', id, 'create_official', 'none', op),
  ];
  await retryBusy(() => c.db.batch(statements));
  return { ok: true, data: { id, version: 1, status: 'pending' } };
}

export async function setPaused(c: Ctx, p: { expected_version: number; paused: boolean; reason_code: ReasonCode }): Promise<Outcome> {
  const denied = need(c, 'moderator');
  if (denied) return denied;
  const op = crypto.randomUUID();
  const t = stamp(c);
  const ok = await won(c, [
    c.db.prepare('UPDATE intake_settings SET paused = ?, updated_at = ?, updated_by = ?, version = version + 1, last_operation_id = ? WHERE id = 1 AND version = ?').bind(p.paused ? 1 : 0, t, c.staff.id, op, p.expected_version),
    audit(c, 'intake_settings', 'settings', '1', p.paused ? 'pause' : 'resume', p.reason_code, op),
  ]);
  return ok ? { ok: true, data: { id: '1', version: p.expected_version + 1, status: p.paused ? 'paused' : 'open' } } : STALE;
}
