// Covers: D01 (invalid values, enums, null vs 0, strings/floats, impossible/future/old dates, unknown keys),
//         D02 (quick = exactly 4 keys, detailed = exactly 8, hidden extras rejected, all-null rejected,
//              note limits, all nine facilities in official), A02 (source/status/role injection rejected),
//         A03 (text safety: control characters, code-point lengths, no input echo).
import { describe, expect, it } from 'vitest';
import {
  fullFacilitiesMap, fullRatings, makeContributionSchema, makeCorrectionSchema, makeOfficialObservationSchema,
  makeSuggestionSchema, parseBounds, pointInBounds, validate,
} from '../../packages/shared/src/validation.ts';
import type { Bounds } from '../../packages/shared/src/validation.ts';
import { FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import { TEST_BOUNDS_JSON, TEST_TODAY } from '../fixtures/index.ts';

const ctx = { today: TEST_TODAY };
const REQ = 'aaea2426-06de-4ba4-a9a0-3db256100a18';
const contribution = makeContributionSchema(ctx);

const quickBody = (over: Record<string, unknown> = {}) => ({
  request_id: REQ, mode: 'quick', visit_date: '2026-11-20', time_band: 'midday', framework_version: '1.0',
  ratings: { sound_level: 2, lighting_level: 3, crowd_level: 1, exit_refuge: null },
  notes: {}, facilities: {}, general_note: 'Occasional conversation.', turnstile_token: 'TEST_ONLY', ...over,
});
const eight = (over: Record<string, unknown> = {}) => ({
  sound_level: 2, sound_predictability: null, lighting_level: 3, lighting_quality: null,
  crowd_level: 1, smell: null, visual_stimulation: null, exit_refuge: 4, ...over,
});
const detailedBody = (over: Record<string, unknown> = {}) => quickBody({
  mode: 'detailed', ratings: eight(), notes: {}, facilities: { seating: 'present' },
  weather: 'Dry', unusual_conditions: 'None', ...over,
});
const fields = (body: unknown, schema: Parameters<typeof validate>[0] = contribution) => {
  const r = validate(schema, body);
  if (r.ok) throw new Error('expected validation to fail');
  return r.fields;
};
const ok = (body: unknown, schema: Parameters<typeof validate>[0] = contribution) => {
  const r = validate(schema, body);
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.fields)}`);
  return r.data as Record<string, unknown>;
};

describe('community contribution: valid payloads', () => {
  it('accepts the spec example (quick)', () => {
    const d = ok(quickBody());
    expect(d['mode']).toBe('quick');
    expect(d['general_note']).toBe('Occasional conversation.');
  });
  it('accepts a detailed payload with partial facilities and null ratings', () => {
    expect(ok(detailedBody())['mode']).toBe('detailed');
  });
  it('defaults optional text to empty strings', () => {
    const b = quickBody();
    delete (b as Record<string, unknown>)['general_note'];
    expect(ok(b)['general_note']).toBe('');
  });
});

describe('D01: ratings', () => {
  it.each([['"3" (string)', '3'], ['3.5 (float)', 3.5], ['0', 0], ['6', 6], ['-1', -1], ['NaN', NaN], ['Infinity', Infinity], ['true', true], ['[]', []], ['{}', {}]])(
    'rejects %s', (_label, value) => {
      expect(fields(quickBody({ ratings: { sound_level: value, lighting_level: 3, crowd_level: 1, exit_refuge: null } }))).toHaveProperty('ratings.sound_level');
    });
  it('treats null as "not assessed", never zero', () => {
    const d = ok(quickBody({ ratings: { sound_level: null, lighting_level: 3, crowd_level: null, exit_refuge: null } }));
    expect((d['ratings'] as Record<string, unknown>)['sound_level']).toBeNull();
  });
  it('requires every quick key to be present (explicit null, not omission)', () => {
    expect(fields(quickBody({ ratings: { sound_level: 2, lighting_level: 3, crowd_level: 1 } }))).toHaveProperty('ratings.exit_refuge', 'This field is required.');
  });
  it('rejects an all-null payload', () => {
    expect(fields(quickBody({ ratings: { sound_level: null, lighting_level: null, crowd_level: null, exit_refuge: null } }))).toEqual({ ratings: 'Rate at least one category.' });
  });
  it('rejects a missing ratings object', () => {
    const b = quickBody() as Record<string, unknown>;
    delete b['ratings'];
    expect(fields(b)).toHaveProperty('ratings');
  });
});

describe('D02: exact key sets and hidden values', () => {
  it('quick rejects detailed-only keys (hidden stale-mode values)', () => {
    const f = fields(quickBody({ ratings: { sound_level: 2, lighting_level: 3, crowd_level: 1, exit_refuge: null, smell: 3 } }));
    expect(f['ratings']).toBe('Remove fields that are not part of this form.');
  });
  it('detailed requires all eight keys', () => {
    const r = eight() as Record<string, unknown>;
    delete r['smell'];
    expect(fields(detailedBody({ ratings: r }))).toHaveProperty('ratings.smell', 'This field is required.');
  });
  it('detailed rejects a ninth key', () => {
    expect(fields(detailedBody({ ratings: eight({ colour: 3 }) }))['ratings']).toBe('Remove fields that are not part of this form.');
  });
  it('quick rejects notes for categories it does not ask about', () => {
    expect(fields(quickBody({ notes: { smell: 'x' } }))).toHaveProperty('notes');
  });
  it('quick rejects any facilities', () => {
    expect(fields(quickBody({ facilities: { seating: 'present' } }))).toHaveProperty('facilities');
  });
  it('quick rejects weather and unusual_conditions (not part of the quick form)', () => {
    expect(fields(quickBody({ weather: 'Dry' }))).toHaveProperty('_form');
  });
  it('detailed accepts all nine facilities with any status', () => {
    const facilities = Object.fromEntries(FACILITY_IDS.map((f, i) => [f, ['present', 'absent', 'unknown'][i % 3]]));
    ok(detailedBody({ facilities }));
  });
  it.each([
    ['bad value', { seating: 'yes' }, 'facilities.seating'],
    ['unknown facility', { swimming_pool: 'present' }, 'facilities'],
    ['null value', { seating: null }, 'facilities.seating'],
  ])('detailed rejects facilities with %s', (_l, facilities, path) => {
    expect(Object.keys(fields(detailedBody({ facilities })))).toEqual([path]);
  });
  it('rejects unknown top-level keys, including role/source/status injection (A02)', () => {
    for (const key of ['source', 'status', 'reviewer_id', 'assessor_id', 'id', 'version', 'location_id', 'is_admin', 'payload_hash']) {
      expect(fields(quickBody({ [key]: 'official' }))).toHaveProperty('_form', 'Remove fields that are not part of this form.');
    }
  });
  it('rejects an unsupported mode and an old framework version', () => {
    expect(fields(quickBody({ mode: 'full' }))).toHaveProperty('mode', 'Choose the quick or detailed form.');
    expect(fields(quickBody({ framework_version: '0.9' }))).toHaveProperty('framework_version');
    expect(fields(quickBody({ framework_version: 1 }))).toHaveProperty('framework_version');
  });
});

describe('D01: dates', () => {
  it.each(['2026-02-30', '2026-13-01', '2026-1-1', '20261120', 'yesterday', '', '2026-11-20T10:00:00Z'])('rejects impossible/loose date %j', (d) => {
    expect(fields(quickBody({ visit_date: d }))).toHaveProperty('visit_date', 'Enter a real date as YYYY-MM-DD.');
  });
  it('rejects tomorrow, accepts today', () => {
    expect(fields(quickBody({ visit_date: '2026-12-01' }))).toHaveProperty('visit_date', 'Choose a date no later than today.');
    ok(quickBody({ visit_date: '2026-11-30' }));
  });
  it('enforces the 365-day community limit inclusively', () => {
    ok(quickBody({ visit_date: '2025-11-30' }));
    expect(fields(quickBody({ visit_date: '2025-11-29' }))).toHaveProperty('visit_date', 'Choose a date within the last 365 days.');
  });
  it('uses the supplied city-local today, not the server clock (timezone boundary)', () => {
    const auckland = makeContributionSchema({ today: '2026-12-01' });
    ok(quickBody({ visit_date: '2026-12-01' }), auckland);
    expect(fields(quickBody({ visit_date: '2026-12-01' }), contribution)).toHaveProperty('visit_date');
  });
  it('rejects unknown time bands but accepts "unknown" for community', () => {
    ok(quickBody({ time_band: 'unknown' }));
    expect(fields(quickBody({ time_band: 'night' }))).toHaveProperty('time_band');
  });
});

describe('D02/A03: text rules', () => {
  const cp = (n: number, ch = 'a') => ch.repeat(n);
  it('enforces note (300) and general note (500) limits at the boundary', () => {
    ok(quickBody({ notes: { sound_level: cp(300) } }));
    expect(fields(quickBody({ notes: { sound_level: cp(301) } }))).toHaveProperty('notes.sound_level');
    ok(quickBody({ general_note: cp(500) }));
    expect(fields(quickBody({ general_note: cp(501) }))).toHaveProperty('general_note');
  });
  it('counts code points, not UTF-16 units (300 emoji are 600 units but 300 code points)', () => {
    const emoji = String.fromCodePoint(0x1f600);
    ok(quickBody({ notes: { sound_level: emoji.repeat(300) } }));
    expect(fields(quickBody({ notes: { sound_level: emoji.repeat(301) } }))).toHaveProperty('notes.sound_level');
  });
  it('rejects control characters, tabs and bidi overrides', () => {
    for (const cpt of [0x00, 0x07, 0x09, 0x1b, 0x7f, 0x85, 0x2028, 0x202e, 0x2066]) {
      expect(fields(quickBody({ general_note: `a${String.fromCodePoint(cpt)}b` }))).toHaveProperty('general_note');
    }
  });
  it('allows line breaks in multi-line fields and normalises CRLF', () => {
    expect(ok(quickBody({ general_note: 'one\r\ntwo' }))['general_note']).toBe('one\ntwo');
  });
  it('normalises to NFC and trims', () => {
    const decomposed = `  ${String.fromCodePoint(0x65, 0x301)}  `;
    expect(ok(quickBody({ general_note: decomposed }))['general_note']).toBe(String.fromCodePoint(0xe9));
  });
  it('stores HTML/SQL payloads verbatim as plain text (escaped at the sink, not mangled here)', () => {
    const xss = '<script>alert(1)</script> \' OR 1=1 --';
    expect(ok(quickBody({ general_note: xss }))['general_note']).toBe(xss);
  });
  it('never echoes submitted values in error messages', () => {
    const marker = 'SECRET-MARKER-12345';
    const f = fields(quickBody({ visit_date: marker, time_band: marker, framework_version: marker, request_id: marker, mode: 'quick', ratings: { sound_level: marker, lighting_level: 1, crowd_level: 1, exit_refuge: 1 } }));
    expect(JSON.stringify(f)).not.toContain(marker);
  });
  it('rejects an empty per-category note (omit the key instead)', () => {
    expect(fields(quickBody({ notes: { sound_level: '   ' } }))).toHaveProperty('notes.sound_level');
  });
});

describe('request id and token', () => {
  it.each([['uppercase', REQ.toUpperCase()], ['v1 uuid', 'aaea2426-06de-1ba4-a9a0-3db256100a18'], ['not a uuid', 'abc'], ['empty', '']])('rejects %s request_id', (_l, v) => {
    expect(fields(quickBody({ request_id: v }))).toHaveProperty('request_id');
  });
  it('requires a token of 1..2048 characters', () => {
    ok(quickBody({ turnstile_token: 'a'.repeat(2048) }));
    expect(fields(quickBody({ turnstile_token: 'a'.repeat(2049) }))).toHaveProperty('turnstile_token');
    expect(fields(quickBody({ turnstile_token: '' }))).toHaveProperty('turnstile_token');
    const b = quickBody() as Record<string, unknown>;
    delete b['turnstile_token'];
    expect(fields(b)).toHaveProperty('turnstile_token');
  });
});

describe('official observation (D02: all nine facilities, notes rule)', () => {
  const schema = makeOfficialObservationSchema(ctx);
  const allFacilities = Object.fromEntries(FACILITY_IDS.map((f) => [f, 'unknown']));
  const body = (over: Record<string, unknown> = {}) => ({
    mode: 'detailed', visit_date: '2026-11-10', time_band: 'midday', framework_version: '1.0',
    ratings: eight({ smell: 1 }), notes: { smell: 'No smell.', exit_refuge: 'Exit near desk.' },
    facilities: allFacilities, unusual_conditions: 'None', environment: 'indoor', ...over,
  });
  it('accepts a complete record', () => ok(body(), schema));
  it('requires all nine facilities, including unknown', () => {
    const partial = { ...allFacilities } as Record<string, unknown>;
    delete partial['headphones_ok'];
    expect(fields(body({ facilities: partial }), schema)).toHaveProperty('facilities.headphones_ok');
  });
  it('rejects time band unknown and future dates, accepts old (historical) dates', () => {
    expect(fields(body({ time_band: 'unknown' }), schema)).toHaveProperty('time_band');
    expect(fields(body({ visit_date: '2026-12-01' }), schema)).toHaveProperty('visit_date');
    ok(body({ visit_date: '2020-05-01' }), schema);
  });
  it('requires source notes for smell, exit/refuge and any rating of 4 or 5', () => {
    const f = fields(body({ ratings: eight({ smell: 2, crowd_level: 4, lighting_level: 5 }), notes: {} }), schema);
    expect(Object.keys(f).sort()).toEqual(['notes.crowd_level', 'notes.exit_refuge', 'notes.lighting_level', 'notes.smell']);
  });
  it('does not require a note for an unrated (null) smell', () => {
    ok(body({ ratings: eight({ smell: null, exit_refuge: null }), notes: {} }), schema);
  });
  it('requires unusual conditions to be stated explicitly', () => {
    expect(fields(body({ unusual_conditions: '' }), schema)).toHaveProperty('unusual_conditions');
  });
  it('requires weather when ANY of the visit was outdoors, decided by the assessor and not by the place category', () => {
    for (const environment of ['part_outdoor', 'outdoor']) {
      expect(fields(body({ environment }), schema), environment).toHaveProperty('weather');
      expect(fields(body({ environment, weather: '   ' }), schema), environment).toHaveProperty('weather');
      ok(body({ environment, weather: 'Dry, light cloud' }), schema);
    }
  });
  it('does not require weather for an indoor visit, but still accepts it when the assessor says it matters', () => {
    ok(body({ environment: 'indoor' }), schema);
    ok(body({ environment: 'indoor', weather: 'Heavy rain on the glass roof' }), schema);
  });
  it('requires the environment to be stated (indoor, part_outdoor or outdoor), never assumed from the place type', () => {
    const b = body() as Record<string, unknown>;
    delete b['environment'];
    expect(fields(b, schema)).toHaveProperty('environment');
    expect(fields(body({ environment: 'garden' }), schema)).toHaveProperty('environment');
  });
  it('rejects quick mode and community-only fields', () => {
    expect(fields(body({ mode: 'quick' }), schema)).toHaveProperty('mode');
    expect(fields(body({ request_id: REQ }), schema)).toHaveProperty('_form');
    expect(fields(body({ assessor_id: 'x' }), schema)).toHaveProperty('_form');
  });
  it('rejects an all-null record', () => {
    expect(fields(body({ ratings: eight({ sound_level: null, lighting_level: null, crowd_level: null, exit_refuge: null }), notes: {} }), schema)).toHaveProperty('ratings');
  });
});

describe('suggestion and correction', () => {
  const bounds = parseBounds(TEST_BOUNDS_JSON) as Bounds;
  const suggestion = makeSuggestionSchema({ ...ctx, bounds });
  const sBody = (over: Record<string, unknown> = {}) => ({
    request_id: REQ, name: 'Fictional Venue', address: '1 Example Street', category: 'library',
    longitude: -29.5, latitude: 10.5, note: '', turnstile_token: 'TEST_ONLY', ...over,
  });
  it('accepts coordinates inside bounds, and both-null / omitted coordinates', () => {
    ok(sBody(), suggestion);
    expect(ok(sBody({ longitude: null, latitude: null }), suggestion)).toMatchObject({ longitude: null, latitude: null });
    const b = sBody() as Record<string, unknown>;
    delete b['longitude'];
    delete b['latitude'];
    expect(ok(b, suggestion)).toMatchObject({ longitude: null, latitude: null });
  });
  it('rejects a single coordinate, out-of-range, NaN and outside-bounds values', () => {
    expect(fields(sBody({ latitude: null }), suggestion)).toHaveProperty('latitude');
    expect(fields(sBody({ longitude: 181 }), suggestion)).toHaveProperty('longitude');
    expect(fields(sBody({ latitude: -91 }), suggestion)).toHaveProperty('latitude');
    expect(fields(sBody({ latitude: NaN }), suggestion)).toHaveProperty('latitude');
    expect(fields(sBody({ longitude: '-29.5' }), suggestion)).toHaveProperty('longitude');
    expect(fields(sBody({ longitude: 0, latitude: 0 }), suggestion)).toHaveProperty('longitude');
  });
  it('enforces name/address/category constraints and rejects line breaks in single-line fields', () => {
    expect(fields(sBody({ name: 'a' }), suggestion)).toHaveProperty('name');
    expect(fields(sBody({ address: 'ab' }), suggestion)).toHaveProperty('address');
    expect(fields(sBody({ category: 'school' }), suggestion)).toHaveProperty('category');
    expect(fields(sBody({ name: 'Two\nLines' }), suggestion)).toHaveProperty('name');
    expect(fields(sBody({ name: 'a'.repeat(121) }), suggestion)).toHaveProperty('name');
    ok(sBody({ name: 'a'.repeat(120) }), suggestion);
  });
  it('ignores bounds when none are configured but still range-checks', () => {
    const open = makeSuggestionSchema(ctx);
    ok(sBody({ longitude: 5, latitude: 5 }), open);
    expect(fields(sBody({ longitude: 500 }), open)).toHaveProperty('longitude');
  });
  it('validates corrections', () => {
    const schema = makeCorrectionSchema();
    const body = { request_id: REQ, field: 'closure', note: 'Seems closed.', turnstile_token: 'TEST_ONLY' };
    ok(body, schema);
    expect(fields({ ...body, field: 'colour' }, schema)).toHaveProperty('field');
    expect(fields({ ...body, note: 'ab' }, schema)).toHaveProperty('note');
    expect(fields({ ...body, note: 'a'.repeat(501) }, schema)).toHaveProperty('note');
    expect(fields({ ...body, location_id: 'x' }, schema)).toHaveProperty('_form');
  });
});

describe('bounds helpers', () => {
  it('parses a valid bounding box (array or JSON string)', () => {
    expect(parseBounds([-1, 50, 1, 51])).toEqual({ west: -1, south: 50, east: 1, north: 51 });
    expect(parseBounds(TEST_BOUNDS_JSON)).toEqual({ west: -30, south: 10, east: -29, north: 11 });
  });
  it.each([
    ['too short', [1, 2, 3]], ['NaN', [0, 0, NaN, 1]], ['strings', ['0', '0', '1', '1']], ['inverted lon', [1, 0, 0, 1]],
    ['inverted lat', [0, 1, 1, 0]], ['out of range', [-181, 0, 0, 1]], ['bad json', '{not json'], ['object', {}], ['null', null],
  ])('rejects %s', (_l, v) => expect(parseBounds(v)).toBeNull());
  it('tests point containment inclusively', () => {
    const b = { west: 0, south: 0, east: 1, north: 1 };
    expect(pointInBounds(0, 0, b)).toBe(true);
    expect(pointInBounds(1, 1, b)).toBe(true);
    expect(pointInBounds(1.0001, 0.5, b)).toBe(false);
  });
});

describe('storage padding helpers', () => {
  it('pads a quick submission to all eight categories with nulls', () => {
    expect(fullRatings({ sound_level: 3 })).toMatchObject({ sound_level: 3, smell: null, exit_refuge: null });
  });
  it('defaults missing facilities to unknown (never absent)', () => {
    const m = fullFacilitiesMap({ seating: 'present' });
    expect(m.seating).toBe('present');
    expect(m.baby_change).toBe('unknown');
    expect(Object.keys(m)).toHaveLength(9);
  });
});
