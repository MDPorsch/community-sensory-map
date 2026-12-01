// A04-A06 support: the pure rules behind the admin Worker. Allowlist parsing, official-pair verification, duplicate detection,
// request validation (never echoes input; the actor and status can never be set by a body), cursors and the CSV guard.
import { describe, expect, it } from 'vitest';
import { csvCell } from '../../apps/admin/src/api.ts';
import { decodeCursor, encodeCursor, facilitiesPutSchema, makeDecisionSchema, makeLocationCreateSchema, makeLocationPatchSchema, publicationSchema, settingsPatchSchema, withdrawSchema } from '../../packages/shared/src/admin-validation.ts';
import { FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import { PAIR_PROBLEM_TEXT, duplicateCandidates, haversineMetres, pairProblem, unratedAcrossPair } from '../../packages/shared/src/official.ts';
import type { PairObservation } from '../../packages/shared/src/official.ts';
import { APPROVE_REASONS, REASON_CODES, REASON_LABELS, REJECT_REASONS, hasRole, parseAllowlist } from '../../packages/shared/src/staff.ts';
import { validate } from '../../packages/shared/src/validation.ts';

describe('the staff allowlist', () => {
  it('accepts a well-formed list, lower-cases emails and removes repeated roles', () => {
    const r = parseAllowlist('{"Maya@Example.Test":["moderator","moderator"],"alex@example.test":["assessor"]}');
    expect(r.ok && [...r.list.entries()]).toEqual([['maya@example.test', ['moderator']], ['alex@example.test', ['assessor']]]);
  });
  it.each([
    ['nothing', undefined], ['empty', ''], ['not JSON', '{'], ['an array', '[]'], ['no entries', '{}'], ['a string role', '{"a@b.test":"moderator"}'],
    ['no roles', '{"a@b.test":[]}'], ['an unknown role', '{"a@b.test":["admin"]}'], ['not an email', '{"nobody":["moderator"]}'], ['the same person twice', '{"a@b.test":["moderator"],"A@b.test":["assessor"]}'],
  ])('fails closed for %s', (_n, raw) => expect(parseAllowlist(raw).ok).toBe(false));
  it('checks roles on the verified staff member', () => {
    expect(hasRole({ id: 's', email: 'e', roles: ['assessor'] }, 'moderator')).toBe(false);
    expect(hasRole({ id: 's', email: 'e', roles: ['assessor'] }, 'assessor')).toBe(true);
  });
  it('every reason code has a plain label, and the screens only offer real codes', () => {
    for (const c of REASON_CODES) expect(REASON_LABELS[c].length).toBeGreaterThan(5);
    for (const c of [...REJECT_REASONS, ...APPROVE_REASONS]) expect(REASON_CODES).toContain(c);
  });
});

const base: PairObservation = { id: 'a', location_id: 'L', source: 'official', status: 'approved', framework_version: '1.0', visit_date: '2026-11-01', time_band: 'morning', assessor_id: 'x', reviewer_id: 'r', ratings: { sound_level: 2, sound_predictability: 1, lighting_level: 3, lighting_quality: 2, crowd_level: 2, smell: 1, visual_stimulation: 2, exit_refuge: 1 } };
const other = (o: Partial<PairObservation>): PairObservation => ({ ...base, id: 'b', visit_date: '2026-11-02', time_band: 'evening', ...o });

describe('official verification: a pair of assessments', () => {
  it('passes for two approved official assessments on different days and at different times', () => expect(pairProblem(base, other({}), 'L', 'maya')).toBeNull());
  it.each([
    ['one missing', undefined, 'two_observations_needed'],
    ['the same record twice', { id: 'a' }, 'same_observation'],
    ['another place', { location_id: 'M' }, 'wrong_location'],
    ['a community report', { source: 'community' as const }, 'not_official'],
    ['not yet approved', { status: 'pending' as const }, 'not_approved'],
    ['an old framework', { framework_version: '0.9' }, 'old_framework'],
    ['an unknown time of day', { time_band: 'unknown' as const }, 'unknown_time_band'],
    ['carried out by the publisher', { assessor_id: 'maya' }, 'publisher_is_assessor'],
    ['the same day', { visit_date: '2026-11-01' }, 'same_date'],
    ['the same time of day', { time_band: 'morning' as const }, 'same_time_band'],
  ])('refuses %s', (_n, over, expected) => {
    expect(pairProblem(base, over === undefined ? undefined : other(over), 'L', 'maya')).toBe(expected);
    expect(PAIR_PROBLEM_TEXT[expected as keyof typeof PAIR_PROBLEM_TEXT]).toMatch(/\.$/);
  });
  it('notices categories that neither assessment rated', () => {
    expect(unratedAcrossPair(base, other({}))).toEqual([]);
    const gap = { ...base.ratings, smell: null };
    expect(unratedAcrossPair({ ratings: gap }, { ratings: gap })).toEqual(['smell']);
    expect(unratedAcrossPair({ ratings: gap }, other({}))).toEqual([]);
  });
});

describe('duplicate detection for suggested places', () => {
  const existing = [
    { id: '1', name: 'The Riverside Library', address: '1 High Street', category: 'library', latitude: 10.5, longitude: -29.5 },
    { id: '2', name: 'Elm Cafe', address: '5 Elm Road', category: 'cafe_restaurant', latitude: 10.6, longitude: -29.4 },
  ];
  it('matches names ignoring case, accents and punctuation', () => {
    expect(duplicateCandidates({ name: 'the riverside LIBRARY!', address: 'x', category: 'other', latitude: null, longitude: null }, existing)).toEqual([{ place: existing[0], reason: 'same_name' }]);
    expect(duplicateCandidates({ name: 'Elm Café', address: 'x', category: 'other', latitude: null, longitude: null }, existing)[0]?.reason).toBe('same_name');
  });
  it('matches addresses, and the same type of place within 100 metres, but not a different type', () => {
    expect(duplicateCandidates({ name: 'Other', address: '5  elm road', category: 'other', latitude: null, longitude: null }, existing)[0]).toMatchObject({ reason: 'same_address' });
    expect(duplicateCandidates({ name: 'Other', address: 'y', category: 'library', latitude: 10.5004, longitude: -29.5 }, existing)[0]).toMatchObject({ reason: 'same_type_nearby' });
    expect(duplicateCandidates({ name: 'Other', address: 'y', category: 'park_garden', latitude: 10.5004, longitude: -29.5 }, existing)).toEqual([]);
    expect(duplicateCandidates({ name: 'Other', address: 'y', category: 'library', latitude: 10.52, longitude: -29.5 }, existing)).toEqual([]);
  });
  it('measures distance sensibly', () => {
    expect(haversineMetres(10, -29, 10, -29)).toBe(0);
    expect(Math.round(haversineMetres(0, 0, 0, 1))).toBe(111195);
  });
});

describe('what staff may send', () => {
  const bounds = { west: -30, south: 10, east: -29, north: 11 };
  const msgs = (r: ReturnType<typeof validate>) => (r.ok ? [] : Object.values(r.fields));
  it('creates a place only inside the covered area, with no status or verification fields', () => {
    const s = makeLocationCreateSchema(bounds);
    expect(validate(s, { name: 'A Place', address: '1 Road', category: 'library', coordinates: { longitude: -29.5, latitude: 10.5 } }).ok).toBe(true);
    expect(validate(s, { name: 'A Place', address: '1 Road', category: 'library', coordinates: null }).ok).toBe(true);
    expect(validate(s, { name: 'A Place', address: '1 Road', category: 'library', coordinates: { longitude: 5, latitude: 10.5 } }).ok).toBe(false);
    for (const extra of [{ status: 'published' }, { verification: 'official' }, { id: 'x' }]) expect(validate(s, { name: 'A Place', address: '1 Road', category: 'library', coordinates: null, ...extra }).ok).toBe(false);
  });
  it('edits through a whitelist: status, verification and the actor cannot be set; an empty edit is refused', () => {
    const s = makeLocationPatchSchema(bounds);
    expect(validate(s, { expected_version: 2, public_summary: 'Hello' }).ok).toBe(true);
    for (const extra of [{ status: 'published' }, { verification: 'official' }, { actor_id: 'me' }, { official_obs_1: 'x' }]) expect(validate(s, { expected_version: 2, name: 'Ok Name', ...extra }).ok).toBe(false);
    expect(validate(s, { expected_version: 2 }).ok).toBe(false);
    expect(validate(s, { expected_version: 0, name: 'Ok Name' }).ok).toBe(false);
    expect(validate(s, { expected_version: '2', name: 'Ok Name' }).ok).toBe(false); // no coercion
  });
  it('requires all nine facilities', () => {
    const all = Object.fromEntries(FACILITY_IDS.map((f) => [f, { status: 'unknown' }]));
    expect(validate(facilitiesPutSchema, { expected_version: 1, facilities: all }).ok).toBe(true);
    const { seating: _drop, ...eight } = all as Record<string, unknown>;
    expect(validate(facilitiesPutSchema, { expected_version: 1, facilities: eight }).ok).toBe(false);
    expect(validate(facilitiesPutSchema, { expected_version: 1, facilities: { ...all, seating: { status: 'maybe' } } }).ok).toBe(false);
    expect(validate(facilitiesPutSchema, { expected_version: 1, facilities: { ...all, seating: { status: 'present', verified_on: '2026-02-30' } } }).ok).toBe(false);
  });
  it('decisions need a coded reason (never free text) and a version', () => {
    const s = makeDecisionSchema(bounds);
    expect(validate(s, { expected_version: 1, decision: 'approve', reason_code: 'valid_observation' }).ok).toBe(true);
    expect(validate(s, { expected_version: 1, decision: 'maybe', reason_code: 'valid_observation' }).ok).toBe(false);
    expect(validate(s, { expected_version: 1, decision: 'reject', reason_code: 'because I said so' }).ok).toBe(false);
    expect(validate(s, { decision: 'reject', reason_code: 'spam' }).ok).toBe(false);
  });
  it('publication, withdrawal and the pause are strict too', () => {
    expect(validate(publicationSchema, { expected_version: 1, action: 'publish_official', reason_code: 'partner_approved', observation_ids: ['aaaaaaaa-1', 'bbbbbbbb-2'], partner_approval_confirmed: true, partner_reference: 'REF' }).ok).toBe(true);
    expect(validate(publicationSchema, { expected_version: 1, action: 'publish_official', reason_code: 'partner_approved', observation_ids: ['aaaaaaaa-1'] }).ok).toBe(false);
    expect(validate(publicationSchema, { expected_version: 1, action: 'delete', reason_code: 'other' }).ok).toBe(false);
    expect(validate(withdrawSchema, { expected_version: 1, reason_code: 'withdrawn' }).ok).toBe(true);
    expect(validate(settingsPatchSchema, { expected_version: 1, paused: 'yes', reason_code: 'maintenance' }).ok).toBe(false);
  });
  it('error messages are plain and never echo what was sent', () => {
    const hostile = '<script>alert(1)</script>';
    const r = validate(makeLocationCreateSchema(bounds), { name: hostile, address: hostile, category: hostile, coordinates: null });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(msgs(r))).not.toContain('script');
  });
});

describe('cursors', () => {
  it('round-trip, and reject tampered, oversized and wrongly shaped tokens', () => {
    const t = encodeCursor(['2026-12-01T10:00:00Z', 'abc']);
    expect(decodeCursor(t, ['string', 'string'])).toEqual(['2026-12-01T10:00:00Z', 'abc']);
    expect(decodeCursor(t, ['string', 'number'])).toBeNull();
    expect(decodeCursor(t, ['string'])).toBeNull();
    for (const bad of [null, '', '!!!', 'a'.repeat(301), encodeCursor({ x: 1 } as never), btoa('not json')]) expect(decodeCursor(bad, ['string', 'string'])).toBeNull();
    expect(decodeCursor(encodeCursor([42]), ['number'])).toEqual([42]);
  });
});

describe('CSV cells', () => {
  it('quote everything and neutralise spreadsheet formulas', () => {
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(3)).toBe('"3"');
    for (const f of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\tx', '\rx']) expect(csvCell(f).startsWith('"\'')).toBe(true);
    expect(csvCell('a,b\nc')).toBe('"a,b\nc"');
  });
});
