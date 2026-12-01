// Canonical JSON and payload hashing for idempotent public intake (spec 03, GAP G-11).
// canonicalJson: recursively key-sorted JSON; rejects values JSON cannot represent faithfully.

export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const k of keys) {
        const v = obj[k];
        if (v === undefined) throw new TypeError('canonicalJson: undefined value');
        parts.push(`${JSON.stringify(k)}:${canonicalJson(v)}`);
      }
      return `{${parts.join(',')}}`;
    }
    default:
      throw new TypeError(`canonicalJson: unsupported type ${typeof value}`);
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const EXCLUDED = new Set(['request_id', 'turnstile_token']);

/**
 * SHA-256 of the canonical normalised payload plus endpoint and target location, excluding the
 * idempotency key and the CAPTCHA token. Same logical submission => same hash on retry.
 */
export async function payloadHash(
  endpoint: 'contribution' | 'suggestion' | 'correction',
  locationId: string | null,
  payload: Record<string, unknown>,
): Promise<string> {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) if (!EXCLUDED.has(k)) body[k] = v;
  return sha256Hex(canonicalJson({ endpoint, location_id: locationId, payload: body }));
}
