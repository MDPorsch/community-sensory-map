// Runtime validation for public intake and official observations (spec 03-data-api, 01-product).
//
// Principles: strict objects (unknown keys rejected), no coercion (a rating of "3" is rejected),
// text normalised (NFC, trimmed, code-point length, no control characters), dates validated by
// round-trip in the city time zone, and error messages that never echo user input.
// The DB CHECK constraints are defence in depth only (see GAP G-05).
import { z } from 'zod';
import { addDays, compareDates, isValidIsoDate } from './dates.ts';
import {
  CATEGORY_IDS,
  FACILITY_IDS,
  FACILITY_STATUSES,
  FRAMEWORK_VERSION,
  LOCATION_CATEGORIES,
  TIME_BANDS,
} from './framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, Ratings, RatingOrNull } from './framework.ts';
import { codePointLength, normalizeText } from './text.ts';

export const MAX_COMMUNITY_VISIT_AGE_DAYS = 365;
export const NOTE_MAX = 300;
export const GENERAL_NOTE_MAX = 500;
export const WEATHER_MAX = 100;
export const UNUSUAL_MAX = 300;

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ValidationContext {
  /** City-local calendar date (YYYY-MM-DD) from the injectable clock. */
  today: string;
  /** City bounds; when set, suggested coordinates must fall inside. */
  bounds?: Bounds;
}

export type FieldErrors = Record<string, string>;
export type ValidationResult<T> = { ok: true; data: T } | { ok: false; fields: FieldErrors };

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

/** Error map: "required" for missing values, otherwise the field-specific message. Never echoes input. */
export function msg(text: string) {
  return { error: (iss: { input?: unknown }) => (iss.input === undefined ? 'This field is required.' : text) };
}

export interface TextOptions {
  min?: number;
  max: number;
  multiline?: boolean;
  label: string;
}

export function text(opts: TextOptions) {
  const min = opts.min ?? 0;
  return z.string(msg(`${opts.label} must be plain text.`)).transform((raw, ctx) => {
    const r = normalizeText(raw, { multiline: opts.multiline ?? false });
    if (!r.ok) {
      ctx.issues.push({
        code: 'custom',
        message: opts.multiline
          ? `${opts.label} contains characters that are not allowed.`
          : `${opts.label} must be a single line without special characters.`,
        input: raw,
      });
      return z.NEVER;
    }
    const len = codePointLength(r.value);
    if (len < min) {
      ctx.issues.push({
        code: 'custom',
        message: min <= 1 ? `${opts.label} is required.` : `${opts.label} must be at least ${min} characters.`,
        input: raw,
      });
      return z.NEVER;
    }
    if (len > opts.max) {
      ctx.issues.push({
        code: 'custom',
        message: `${opts.label} must be ${opts.max} characters or fewer.`,
        input: raw,
      });
      return z.NEVER;
    }
    return r.value;
  });
}

const rating = z
  .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)], msg('Choose a rating from 1 to 5, or leave it not assessed.'))
  .nullable();

const facilityStatus = z.enum(FACILITY_STATUSES, msg('Choose present, absent or not sure.'));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const requestId = z.string(msg('Request ID is invalid.')).regex(UUID_V4, { error: 'Request ID is invalid.' });
const turnstileToken = z.string(msg('Complete the verification check.')).min(1, { error: 'Complete the verification check.' }).max(2048, { error: 'Verification token is invalid.' });
const frameworkVersion = z.literal(FRAMEWORK_VERSION, {
  error: 'This form is out of date. Reload the page and try again.',
});
const timeBand = z.enum(TIME_BANDS, msg('Choose a time of day, or "Not sure".'));
const officialTimeBand = z.enum(['morning', 'midday', 'afternoon', 'evening', 'late'], msg('Choose a time band.'));

/** Visit date: real calendar date, not after today; community visits also not older than the limit. */
function visitDate(ctx: ValidationContext, maxAgeDays: number | null) {
  return z.string(msg('Enter a real date as YYYY-MM-DD.')).transform((s, zctx) => {
    if (!isValidIsoDate(s)) {
      zctx.issues.push({ code: 'custom', message: 'Enter a real date as YYYY-MM-DD.', input: s });
      return z.NEVER;
    }
    if (compareDates(s, ctx.today) > 0) {
      zctx.issues.push({ code: 'custom', message: 'Choose a date no later than today.', input: s });
      return z.NEVER;
    }
    if (maxAgeDays !== null && compareDates(s, addDays(ctx.today, -maxAgeDays)) < 0) {
      zctx.issues.push({ code: 'custom', message: `Choose a date within the last ${maxAgeDays} days.`, input: s });
      return z.NEVER;
    }
    return s;
  });
}

const note = text({ min: 1, max: NOTE_MAX, multiline: true, label: 'Note' });

const quickRatings = z.strictObject(
  {
    sound_level: rating,
    lighting_level: rating,
    crowd_level: rating,
    exit_refuge: rating,
  },
  { error: (iss) => (iss.code === 'unrecognized_keys' ? 'Remove fields that are not part of this form.' : 'Check the ratings.') },
);

const detailedRatings = z.strictObject(
  {
    sound_level: rating,
    sound_predictability: rating,
    lighting_level: rating,
    lighting_quality: rating,
    crowd_level: rating,
    smell: rating,
    visual_stimulation: rating,
    exit_refuge: rating,
  },
  { error: (iss) => (iss.code === 'unrecognized_keys' ? 'Remove fields that are not part of this form.' : 'Check the ratings.') },
);

const quickNotes = z.strictObject(
  {
    sound_level: note.optional(),
    lighting_level: note.optional(),
    crowd_level: note.optional(),
    exit_refuge: note.optional(),
  },
  { error: 'Notes can only be added for the categories in this form.' },
);

const detailedNotes = z.strictObject(
  {
    sound_level: note.optional(),
    sound_predictability: note.optional(),
    lighting_level: note.optional(),
    lighting_quality: note.optional(),
    crowd_level: note.optional(),
    smell: note.optional(),
    visual_stimulation: note.optional(),
    exit_refuge: note.optional(),
  },
  { error: 'Notes can only be added for the categories in this form.' },
);

const emptyObject = z.strictObject({}, { error: 'This field is not used in the quick form.' });

const partialFacilities = z.strictObject(
  {
    accessible_toilet: facilityStatus.optional(),
    standard_toilet: facilityStatus.optional(),
    baby_change: facilityStatus.optional(),
    seating: facilityStatus.optional(),
    step_free: facilityStatus.optional(),
    quiet_hours: facilityStatus.optional(),
    staff_awareness: facilityStatus.optional(),
    assistance_dogs: facilityStatus.optional(),
    headphones_ok: facilityStatus.optional(),
  },
  { error: 'Choose present, absent or not sure for each facility.' },
);

const fullFacilities = z.strictObject(
  {
    accessible_toilet: facilityStatus,
    standard_toilet: facilityStatus,
    baby_change: facilityStatus,
    seating: facilityStatus,
    step_free: facilityStatus,
    quiet_hours: facilityStatus,
    staff_awareness: facilityStatus,
    assistance_dogs: facilityStatus,
    headphones_ok: facilityStatus,
  },
  { error: 'Record all nine facilities, including not sure.' },
);

function nonNullRatingCount(r: Record<string, RatingOrNull | undefined>): number {
  return Object.values(r).filter((v) => v !== null && v !== undefined).length;
}

const generalNote = text({ max: GENERAL_NOTE_MAX, multiline: true, label: 'General note' }).optional().default('');
const weatherOptional = text({ max: WEATHER_MAX, label: 'Weather' }).optional().default('');
const unusualOptional = text({ max: UNUSUAL_MAX, label: 'Unusual conditions' }).optional().default('');

// ---------------------------------------------------------------------------------------------
// Community contribution
// ---------------------------------------------------------------------------------------------

export function makeContributionSchema(ctx: ValidationContext) {
  const common = {
    request_id: requestId,
    visit_date: visitDate(ctx, MAX_COMMUNITY_VISIT_AGE_DAYS),
    time_band: timeBand,
    framework_version: frameworkVersion,
    general_note: generalNote,
    turnstile_token: turnstileToken,
  };
  const strictMsg = { error: 'Remove fields that are not part of this form.' };
  const quick = z.strictObject(
    {
      ...common,
      mode: z.literal('quick'),
      ratings: quickRatings,
      notes: quickNotes,
      facilities: emptyObject,
    },
    strictMsg,
  );
  const detailed = z.strictObject(
    {
      ...common,
      mode: z.literal('detailed'),
      ratings: detailedRatings,
      notes: detailedNotes,
      facilities: partialFacilities,
      weather: weatherOptional,
      unusual_conditions: unusualOptional,
    },
    strictMsg,
  );
  return z
    .discriminatedUnion('mode', [quick, detailed], { error: 'Choose the quick or detailed form.' })
    .superRefine((v, zctx) => {
      if (nonNullRatingCount(v.ratings) === 0) {
        zctx.addIssue({ code: 'custom', path: ['ratings'], message: 'Rate at least one category.' });
      }
    });
}

export type ContributionInput = z.infer<ReturnType<typeof makeContributionSchema>>;

// ---------------------------------------------------------------------------------------------
// Official observation (authenticated assessor; no CAPTCHA, no request id)
// ---------------------------------------------------------------------------------------------

/** Dimensions whose rating always needs a source note in an official observation (spec 01). */
export const ALWAYS_NOTED: readonly CategoryId[] = ['smell', 'exit_refuge'];

/**
 * Where the assessment took place (owner decision 1 Dec 2026): weather is required when any of it was outdoors,
 * decided by the ASSESSOR for this visit, not by the place's category. An indoor visit needs no weather unless the
 * assessor chooses to record it because it matters to what was observed.
 */
export const ASSESSMENT_ENVIRONMENTS = ['indoor', 'part_outdoor', 'outdoor'] as const;
export type AssessmentEnvironment = (typeof ASSESSMENT_ENVIRONMENTS)[number];

export function makeOfficialObservationSchema(ctx: ValidationContext) {
  return z
    .strictObject(
      {
        mode: z.literal('detailed'),
        visit_date: visitDate(ctx, null), // older official visits may be entered as historical (flagged stale)
        time_band: officialTimeBand,
        framework_version: frameworkVersion,
        ratings: detailedRatings,
        notes: detailedNotes,
        facilities: fullFacilities,
        environment: z.enum(ASSESSMENT_ENVIRONMENTS, msg('Say whether the visit was indoors, partly outdoors or outdoors.')),
        weather: weatherOptional,
        // "None" or "unknown" must be written explicitly so the field is never silently skipped.
        unusual_conditions: text({ min: 1, max: UNUSUAL_MAX, label: 'Unusual conditions (write "none" or "unknown" if not applicable)' }),
        general_note: generalNote,
      },
      { error: 'Remove fields that are not part of this form.' },
    )
    .superRefine((v, zctx) => {
      if (nonNullRatingCount(v.ratings) === 0) {
        zctx.addIssue({ code: 'custom', path: ['ratings'], message: 'Rate at least one category.' });
      }
      if (v.environment !== 'indoor' && v.weather === '') {
        zctx.addIssue({ code: 'custom', path: ['weather'], message: 'Record the weather for a visit that was partly or fully outdoors.' });
      }
      for (const id of CATEGORY_IDS) {
        const r = v.ratings[id];
        if (r === null) continue;
        const needs = ALWAYS_NOTED.includes(id) || r >= 4;
        if (needs && (v.notes[id] === undefined || v.notes[id] === '')) {
          zctx.addIssue({
            code: 'custom',
            path: ['notes', id],
            message: 'A source note is required for this rating.',
          });
        }
      }
    });
}

export type OfficialObservationInput = z.infer<ReturnType<typeof makeOfficialObservationSchema>>;

// ---------------------------------------------------------------------------------------------
// Suggestion and correction
// ---------------------------------------------------------------------------------------------

export function parseBounds(raw: unknown): Bounds | null {
  let v = raw;
  if (typeof raw === 'string') {
    try {
      v = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [west, south, east, north] = v as [number, number, number, number];
  if (west < -180 || east > 180 || south < -90 || north > 90) return null;
  if (!(west < east) || !(south < north)) return null; // antimeridian-crossing boxes are not supported
  return { west, south, east, north };
}

export function pointInBounds(longitude: number, latitude: number, b: Bounds): boolean {
  return longitude >= b.west && longitude <= b.east && latitude >= b.south && latitude <= b.north;
}

const coordinate = (lo: number, hi: number, label: string) =>
  z.number(msg(`${label} must be a number.`)).min(lo, { error: `${label} is out of range.` }).max(hi, { error: `${label} is out of range.` }).nullable().optional();

const locationCategory = z.enum(LOCATION_CATEGORIES, msg('Choose a place type.'));

export function makeSuggestionSchema(ctx: ValidationContext) {
  return z
    .strictObject(
      {
        request_id: requestId,
        name: text({ min: 2, max: 120, label: 'Name' }),
        address: text({ min: 3, max: 240, label: 'Address' }),
        category: locationCategory,
        longitude: coordinate(-180, 180, 'Longitude'),
        latitude: coordinate(-90, 90, 'Latitude'),
        note: text({ max: 500, multiline: true, label: 'Note' }).optional().default(''),
        turnstile_token: turnstileToken,
      },
      { error: 'Remove fields that are not part of this form.' },
    )
    .superRefine((v, zctx) => {
      const hasLon = v.longitude !== null && v.longitude !== undefined;
      const hasLat = v.latitude !== null && v.latitude !== undefined;
      if (hasLon !== hasLat) {
        zctx.addIssue({
          code: 'custom',
          path: [hasLon ? 'latitude' : 'longitude'],
          message: 'Give both longitude and latitude, or leave both blank.',
        });
        return;
      }
      if (hasLon && hasLat && ctx.bounds && !pointInBounds(v.longitude as number, v.latitude as number, ctx.bounds)) {
        zctx.addIssue({
          code: 'custom',
          path: ['longitude'],
          message: 'Choose a point inside the pilot area, or leave the position blank.',
        });
      }
    })
    .transform((v) => ({
      ...v,
      // Normalise "both omitted" and "both null" to explicit nulls.
      longitude: v.longitude ?? null,
      latitude: v.latitude ?? null,
    }));
}

export type SuggestionInput = z.infer<ReturnType<typeof makeSuggestionSchema>>;

export const CORRECTION_FIELDS = ['address', 'coordinates', 'closure', 'facility', 'sensory', 'privacy', 'other'] as const;

export function makeCorrectionSchema() {
  return z.strictObject(
    {
      request_id: requestId,
      field: z.enum(CORRECTION_FIELDS, msg('Choose what the problem is about.')),
      note: text({ min: 3, max: 500, multiline: true, label: 'Note' }),
      turnstile_token: turnstileToken,
    },
    { error: 'Remove fields that are not part of this form.' },
  );
}

export type CorrectionInput = z.infer<ReturnType<typeof makeCorrectionSchema>>;

// ---------------------------------------------------------------------------------------------
// Result mapping
// ---------------------------------------------------------------------------------------------

const MAX_FIELD_ERRORS = 20;

export function issuesToFields(issues: readonly z.core.$ZodIssue[]): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.length === 0 ? '_form' : issue.path.map(String).join('.');
    if (fields[key] !== undefined) continue;
    if (Object.keys(fields).length >= MAX_FIELD_ERRORS) break;
    fields[key] =
      issue.code === 'unrecognized_keys' ? 'Remove fields that are not part of this form.' : issue.message;
  }
  return fields;
}

export function validate<S extends z.ZodType>(schema: S, body: unknown): ValidationResult<z.output<S>> {
  const r = schema.safeParse(body);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, fields: issuesToFields(r.error.issues) };
}

/** Pads a submitted rating map to all eight categories for storage (quick form leaves four as null). */
export function fullRatings(submitted: Partial<Record<CategoryId, RatingOrNull>>): Ratings {
  const out = {} as Ratings;
  for (const id of CATEGORY_IDS) out[id] = submitted[id] ?? null;
  return out;
}

/** All nine facilities as a full map, defaulting to "unknown" for any not submitted. */
export function fullFacilitiesMap(
  submitted: Partial<Record<FacilityId, FacilityStatus | undefined>>,
): Record<FacilityId, FacilityStatus> {
  const out = {} as Record<FacilityId, FacilityStatus>;
  for (const id of FACILITY_IDS) out[id] = submitted[id] ?? 'unknown';
  return out;
}
