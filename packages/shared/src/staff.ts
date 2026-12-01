// Staff roles, the server-side allowlist and the reason codes (spec 03 admin routes, spec 05 authentication).
// The allowlist is a secret (STAFF_ALLOWLIST_JSON), compared against the verified email claim, lower-cased and trimmed.
// The audit trail records the stable Access subject (`sub`), never the email.
export const ROLES = ['moderator', 'assessor'] as const;
export type Role = (typeof ROLES)[number];

export interface Staff {
  /** Stable opaque Cloudflare Access subject: the actor in every audit record. */
  id: string;
  /** The verified email, used for display and the allowlist only. Never stored in the database. */
  email: string;
  roles: readonly Role[];
}

export type Allowlist = Map<string, readonly Role[]>;

/** {"person@example.org": ["moderator", "assessor"]}. Unknown roles, empty lists and malformed input are rejected as a whole. */
export function parseAllowlist(raw: unknown): { ok: true; list: Allowlist } | { ok: false } {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ok: false };
  const list: Allowlist = new Map();
  for (const [email, roles] of Object.entries(parsed)) {
    if (!Array.isArray(roles) || roles.length === 0 || !roles.every((r): r is Role => (ROLES as readonly unknown[]).includes(r))) return { ok: false };
    const key = email.trim().toLowerCase();
    if (key === '' || !key.includes('@') || list.has(key)) return { ok: false };
    list.set(key, [...new Set(roles)]);
  }
  return list.size > 0 ? { ok: true, list } : { ok: false };
}

export const hasRole = (staff: Staff, role: Role): boolean => staff.roles.includes(role);

export const REASON_CODES = [
  'valid_observation', 'duplicate', 'out_of_scope', 'spam', 'personal_data', 'inappropriate', 'insufficient_information', 'verified_location',
  'correction_resolved', 'partner_approved', 'data_correction', 'withdrawn', 'privacy', 'maintenance', 'other',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** Plain-language labels for the moderation screens. */
export const REASON_LABELS: Record<ReasonCode, string> = {
  valid_observation: 'It is a genuine, factual report',
  duplicate: 'It duplicates something we already have',
  out_of_scope: 'It is outside what this map covers',
  spam: 'It is spam',
  personal_data: 'It contains personal information',
  inappropriate: 'It is inappropriate',
  insufficient_information: 'There is not enough information',
  verified_location: 'The place has been checked',
  correction_resolved: 'The correction has been dealt with',
  partner_approved: 'The partner has approved it',
  data_correction: 'We corrected the information',
  withdrawn: 'It was withdrawn',
  privacy: 'A privacy or safety concern',
  maintenance: 'Routine maintenance',
  other: 'Another reason',
};

/** Reasons offered when REJECTING, and when APPROVING; the API accepts any code but the screens stay short. */
export const REJECT_REASONS: readonly ReasonCode[] = ['duplicate', 'out_of_scope', 'spam', 'personal_data', 'inappropriate', 'insufficient_information', 'other'];
export const APPROVE_REASONS: readonly ReasonCode[] = ['valid_observation', 'verified_location', 'correction_resolved', 'data_correction'];
