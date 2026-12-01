// Covers: A01 (missing or unsafe admin configuration fails closed) and the test-only sign-in being refused outside local/test.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAdminConfig } from '../../packages/shared/src/config.ts';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';

const wrangler = parseJsonc(readFileSync(resolve(import.meta.dirname, '../../apps/admin/wrangler.jsonc'), 'utf8')) as Record<string, Json>;
const local = wrangler['vars'] as Record<string, string>;
const staging = { ...local, APP_ENV: 'staging', ADMIN_ORIGIN: 'https://staff.example.org', PUBLIC_ORIGIN: 'https://map.example.org', ACCESS_ISSUER: 'https://team.cloudflareaccess.com', ACCESS_AUD: 'abc123' };
const refused = (env: Record<string, unknown>): string => {
  const r = parseAdminConfig(env);
  if (r.ok) throw new Error('expected the configuration to be refused');
  return r.problems.join(' | ');
};

describe('admin configuration', () => {
  it('the committed local configuration is refused until a sign-in is configured (nobody gets in by default)', () => {
    expect(refused(local)).toMatch(/not configured/);
  });
  it('accepts the local test sign-in and keeps every flag off unless set', () => {
    const r = parseAdminConfig({ ...local, ACCESS_TEST_JWKS: '{"keys":[]}' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.testAccess).toEqual({ jwks: '{"keys":[]}', privateJwk: null });
    expect(r.config.flags).toEqual({ contributions: false, suggestions: false, corrections: false, communityLocations: false });
  });
  it('accepts a real Access setup in staging and production, with no test sign-in', () => {
    for (const appEnv of ['staging', 'production']) {
      const r = parseAdminConfig({ ...staging, APP_ENV: appEnv });
      expect(r.ok, appEnv).toBe(true);
      if (r.ok) {
        expect(r.config.testAccess).toBeNull();
        expect(r.config.access).toEqual({ issuer: 'https://team.cloudflareaccess.com', audience: 'abc123' });
      }
    }
  });
  it('refuses the test-only sign-in outside local and test, whatever else is set', () => {
    expect(refused({ ...staging, ACCESS_TEST_JWKS: '{"keys":[]}' })).toMatch(/only local and test/);
    expect(refused({ ...staging, ACCESS_TEST_PRIVATE_JWK: '{}' })).toMatch(/only local and test/);
    expect(refused({ ...staging, APP_ENV: 'production', ACCESS_TEST_JWKS: '{"keys":[]}' })).toMatch(/only local and test/);
  });
  it('refuses missing or malformed Access settings and unknown environments', () => {
    expect(refused({ ...staging, ACCESS_ISSUER: '' })).toMatch(/ACCESS_ISSUER/);
    expect(refused({ ...staging, ACCESS_ISSUER: 'http://team.cloudflareaccess.com' })).toMatch(/ACCESS_ISSUER/);
    expect(refused({ ...staging, ACCESS_ISSUER: 'https://team.cloudflareaccess.com/extra' })).toMatch(/ACCESS_ISSUER/);
    expect(refused({ ...staging, ACCESS_AUD: '' })).toMatch(/ACCESS_AUD/);
    expect(refused({ ...staging, APP_ENV: 'preview' })).toMatch(/APP_ENV/);
    expect(refused({})).toMatch(/APP_ENV/);
  });
  it('refuses placeholders, bad flags, bad time zones and bad bounds', () => {
    expect(refused({ ...staging, ADMIN_ORIGIN: 'OWNER_SUPPLIED' })).toMatch(/ADMIN_ORIGIN/);
    expect(refused({ ...staging, ENABLE_CORRECTIONS: 'yes' })).toMatch(/ENABLE_CORRECTIONS/);
    expect(refused({ ...staging, CITY_TIME_ZONE: 'Mars/Olympus' })).toMatch(/CITY_TIME_ZONE/);
    expect(refused({ ...staging, CITY_BOUNDS_JSON: '[1,2,3]' })).toMatch(/CITY_BOUNDS_JSON/);
    expect(refused({ ...staging, CITY_BOUNDS_JSON: '[10,0,5,1]' })).toMatch(/CITY_BOUNDS_JSON/);
  });
});
