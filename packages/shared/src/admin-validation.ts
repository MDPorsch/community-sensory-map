// Validation of everything staff send (spec 03 admin routes). Strict objects, no coercion, errors that never echo input.
// The acting person is NEVER taken from a body: it comes from the verified Access token.
import { z } from 'zod';
import { FACILITY_IDS, FACILITY_STATUSES, LOCATION_CATEGORIES } from './framework.ts';
import { isValidIsoDate } from './dates.ts';
import { REASON_CODES } from './staff.ts';
import { text, msg } from './validation.ts';
import type { Bounds } from './validation.ts';

const version = z.number(msg('Reload the page and try again.')).int().min(1).max(1_000_000);
const reason = z.enum(REASON_CODES, msg('Choose a reason.'));
const uuidLike = z.string(msg('That is not a valid reference.')).min(8).max(64).regex(/^[0-9a-zA-Z-]+$/, { error: 'That is not a valid reference.' });
const strict = { error: 'Remove fields that are not part of this form.' };

const name = text({ min: 2, max: 120, label: 'Name' });
const address = text({ min: 3, max: 240, label: 'Address' });
const category = z.enum(LOCATION_CATEGORIES, msg('Choose a type of place.'));
const summary = text({ max: 700, multiline: true, label: 'Summary' });
const isoDate = z.string(msg('Enter a real date as YYYY-MM-DD.')).refine((s) => isValidIsoDate(s), { error: 'Enter a real date as YYYY-MM-DD.' });

function coordinate(bounds: Bounds | undefined) {
  return z
    .strictObject({ longitude: z.number(msg('Enter a longitude.')).min(-180).max(180), latitude: z.number(msg('Enter a latitude.')).min(-90).max(90) }, { error: 'Give both longitude and latitude.' })
    .refine((c) => !bounds || (c.longitude >= bounds.west && c.longitude <= bounds.east && c.latitude >= bounds.south && c.latitude <= bounds.north), { error: 'That point is outside the area this map covers.' });
}

/** POST /api/v1/locations */
export function makeLocationCreateSchema(bounds?: Bounds) {
  return z.strictObject({ name, address, category, coordinates: coordinate(bounds).nullable().default(null), public_summary: summary.optional().default('') }, strict);
}

/** PATCH /api/v1/locations/:id : a whitelist; status and verification can never be set here. */
export function makeLocationPatchSchema(bounds?: Bounds) {
  return z
    .strictObject(
      {
        expected_version: version,
        name: name.optional(),
        address: address.optional(),
        category: category.optional(),
        coordinates: coordinate(bounds).optional(),
        public_summary: summary.optional(),
        operational_status: z.enum(['open', 'temporarily_closed', 'unknown'], msg('Choose open, temporarily closed or not sure.')).optional(),
        refuge_status: z.enum(FACILITY_STATUSES, msg('Choose present, absent or not sure.')).optional(),
        refuge_note: text({ max: 300, label: 'Quiet space note' }).optional(),
        refuge_verified_on: isoDate.nullable().optional(),
        reason_code: reason.optional().default('data_correction'),
      },
      strict,
    )
    .refine((v) => Object.keys(v).some((k) => !['expected_version', 'reason_code'].includes(k)), { error: 'Change at least one thing.' });
}

const facility = z.strictObject(
  { status: z.enum(FACILITY_STATUSES, msg('Choose present, absent or not sure.')), detail: text({ max: 300, label: 'Detail' }).optional().default(''), verified_on: isoDate.nullable().optional().default(null), source_note: text({ max: 300, label: 'Source' }).nullable().optional().default(null) },
  strict,
);

/** PUT /api/v1/locations/:id/facilities : all nine, atomically, with an optional quiet-space update. */
export const facilitiesPutSchema = z.strictObject(
  {
    expected_version: version,
    facilities: z.strictObject(Object.fromEntries(FACILITY_IDS.map((f) => [f, facility])) as Record<(typeof FACILITY_IDS)[number], typeof facility>, { error: 'Record all nine facilities, including not sure.' }),
    refuge: z.strictObject({ status: z.enum(FACILITY_STATUSES, msg('Choose present, absent or not sure.')), note: text({ max: 300, label: 'Quiet space note' }).default(''), verified_on: isoDate.nullable().default(null) }, strict).optional(),
    reason_code: reason.optional().default('data_correction'),
  },
  strict,
);
export type FacilitiesPut = z.infer<typeof facilitiesPutSchema>;

/** POST /api/v1/queue/:kind/:id/decision */
export function makeDecisionSchema(bounds?: Bounds) {
  return z.strictObject(
    {
      expected_version: version,
      decision: z.enum(['approve', 'reject'], msg('Choose approve or reject.')),
      reason_code: reason,
      /** Official observations only: the neutral sentence the public may read. */
      public_note: text({ max: 700, multiline: true, label: 'Public note' }).optional(),
      /** Suggestions: the verified details for the new draft place... */
      place: z.strictObject({ name, address, category, coordinates: coordinate(bounds).nullable() }, strict).optional(),
      /** ...or an existing place the suggestion duplicates. */
      existing_location_id: uuidLike.optional(),
    },
    strict,
  );
}

/** POST /api/v1/locations/:id/publication */
export const publicationSchema = z.strictObject(
  {
    expected_version: version,
    action: z.enum(['publish_community', 'publish_official', 'unpublish', 'archive'], msg('Choose what to do.')),
    reason_code: reason,
    /** publish_community: the moderator confirms the place is real, public and correctly described. */
    confirm_verified: z.boolean().optional(),
    /** publish_official: the qualifying pair and the partner's approval. */
    observation_ids: z.array(uuidLike).length(2, { error: 'Choose two assessments.' }).optional(),
    partner_approval_confirmed: z.boolean().optional(),
    partner_reference: text({ min: 1, max: 120, label: 'Partner reference' }).optional(),
    exception_reason: text({ max: 300, label: 'Exception reason' }).optional(),
  },
  strict,
);

/** POST /api/v1/queue/observation/:id/withdraw */
export const withdrawSchema = z.strictObject({ expected_version: version, reason_code: reason }, strict);

/** PATCH /api/v1/settings */
export const settingsPatchSchema = z.strictObject({ expected_version: version, paused: z.boolean(msg('Choose paused or open.')), reason_code: reason }, strict);

export const QUEUE_KINDS = ['observation', 'suggestion', 'correction'] as const;
export type QueueKind = (typeof QUEUE_KINDS)[number];

// ---------------------------------------------------------------------------------------------
// Opaque, validated cursors: (created_at, id) for queues, an integer id for the audit log.
// ---------------------------------------------------------------------------------------------

const b64 = (s: string): string => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string): string => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

export const encodeCursor = (parts: readonly (string | number)[]): string => b64(JSON.stringify(parts));

/** Returns the parts or null; a tampered or malformed token is never partly trusted. */
export function decodeCursor(token: string | null, shape: readonly ('string' | 'number')[]): (string | number)[] | null {
  if (token === null || token === '' || token.length > 300 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const v: unknown = JSON.parse(unb64(token));
    if (!Array.isArray(v) || v.length !== shape.length) return null;
    return v.every((p, i) => typeof p === shape[i]) ? (v as (string | number)[]) : null;
  } catch {
    return null;
  }
}
