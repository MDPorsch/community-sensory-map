// Public intake: the pure parts (spec 02/05: caps, rate keys, origin check, receipts). The Worker does the I/O.
// Nothing here stores or logs an IP address: a rate key is an HMAC, so it cannot be reversed to an address.

export const INTAKE_CAPS = {
  /** Accepted public submissions per UTC day across the whole site (spec 02 pilot caps). */
  perDay: 50,
  /** Per rate key per day. */
  perKeyDay: 10,
  /** Per rate key per place per day. */
  perKeyLocationDay: 3,
  /** Pending public submissions allowed in the moderation queue. */
  maxPending: 100,
  /** Largest accepted request body. */
  maxBodyBytes: 16 * 1024,
} as const;

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer): string => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** HMAC-SHA256 of `scope|value` under the secret. The raw value (an IP address, a place id) is never stored. */
export async function rateKey(secret: string, scope: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${scope}|${value}`)));
}

/** UTC calendar day (YYYY-MM-DD): counters are bucketed by it and purged the next day. */
export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);
export const utcYesterday = (now: Date): string => utcDay(new Date(now.getTime() - 86_400_000));

/** Seconds until the next UTC midnight, for Retry-After when a daily cap is reached. */
export function secondsUntilUtcMidnight(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

/** Writes need the exact configured origin (spec 03). A missing Origin is refused. */
export function originAllowed(originHeader: string | null, expected: string): boolean {
  return originHeader !== null && expected !== '' && originHeader === expected;
}

/** A short, non-identifying receipt shown to the contributor and usable in a conversation with a moderator. */
export function receiptFor(observationId: string): string {
  return observationId.replace(/-/g, '').slice(-8).toUpperCase();
}

export type CapVerdict = { ok: true } | { ok: false; which: 'site' | 'key' | 'key-location' };

export function checkCaps(counts: { site: number; key: number; keyLocation: number }): CapVerdict {
  if (counts.site >= INTAKE_CAPS.perDay) return { ok: false, which: 'site' };
  if (counts.key >= INTAKE_CAPS.perKeyDay) return { ok: false, which: 'key' };
  if (counts.keyLocation >= INTAKE_CAPS.perKeyLocationDay) return { ok: false, which: 'key-location' };
  return { ok: true };
}
