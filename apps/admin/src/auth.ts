// Cloudflare Access verification (spec 05 "Authentication and authorization"). Every request is verified here, by this
// Worker, even though Access already protects the hostname: assets and API are Worker-first. Nothing is trusted without a
// valid signature: issuer exact, audience exact, RS256 only, expiry required, 30 s tolerance at most, an email on the
// server-side allowlist (lower-cased, trimmed), a stable `sub` as the actor. Service tokens carry no email and are refused.
import { createLocalJWKSet, createRemoteJWKSet, errors, jwtVerify } from 'jose';
import type { JSONWebKeySet } from 'jose';
import type { AdminConfig } from '../../../packages/shared/src/config.ts';
import { parseAllowlist } from '../../../packages/shared/src/staff.ts';
import type { Staff } from '../../../packages/shared/src/staff.ts';

export type AuthResult =
  | { ok: true; staff: Staff }
  /** No usable credential: Access should have sent the person to sign in. */
  | { ok: false; status: 401 }
  /** Signed in but not allowed here (not on the allowlist): never reveal which. */
  | { ok: false; status: 403 }
  /** The allowlist or the sign-in keys are unavailable: fail closed. */
  | { ok: false; status: 503 };

export const TEST_COOKIE = 'sm_test_access';

const remote = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function keysFor(config: AdminConfig) {
  if (config.testAccess) return createLocalJWKSet(JSON.parse(config.testAccess.jwks) as JSONWebKeySet);
  let set = remote.get(config.access.issuer);
  if (!set) {
    // The JWKS location comes from configuration, never from the token. Keys are cached and rotate on demand.
    set = createRemoteJWKSet(new URL(`${config.access.issuer}/cdn-cgi/access/certs`), { cooldownDuration: 30_000, cacheMaxAge: 600_000, timeoutDuration: 3_000 });
    remote.set(config.access.issuer, set);
  }
  return set;
}

function cookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function verifyStaff(request: Request, config: AdminConfig, env: Record<string, unknown>): Promise<AuthResult> {
  const allow = parseAllowlist(env['STAFF_ALLOWLIST_JSON']);
  if (!allow.ok) return { ok: false, status: 503 }; // no allowlist: nobody gets in
  // The Access assertion header is the real credential. The local test cookie exists only when test sign-in is configured.
  const token = request.headers.get('cf-access-jwt-assertion') ?? (config.testAccess ? cookie(request, TEST_COOKIE) : null);
  if (!token) return { ok: false, status: 401 };
  try {
    const { payload } = await jwtVerify(token, keysFor(config), {
      issuer: config.access.issuer,
      audience: config.access.audience,
      algorithms: ['RS256'],
      clockTolerance: 30,
      requiredClaims: ['exp', 'sub'],
    });
    const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    if (email === '' || sub === '' || sub.length > 128) return { ok: false, status: 401 };
    const roles = allow.list.get(email);
    if (!roles) return { ok: false, status: 403 };
    return { ok: true, staff: { id: sub, email, roles } };
  } catch (e) {
    // A bad or expired token is "not signed in"; a failure to fetch the keys is our problem and fails closed.
    if (e instanceof errors.JWKSTimeout || e instanceof errors.JWKSInvalid) return { ok: false, status: 503 };
    return { ok: false, status: 401 };
  }
}
