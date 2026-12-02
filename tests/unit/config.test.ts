// Covers: spec 02 config rules (strict flags, no placeholders, https outside local, no secrets in the public view),
//         O02 (malformed public config is refused, not guessed).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBooleanFlag, parsePublicConfig, publicConfigView } from '../../packages/shared/src/config.ts';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';

const wrangler = parseJsonc(readFileSync(resolve(import.meta.dirname, '../../apps/public/wrangler.jsonc'), 'utf8')) as Record<string, Json>;
const localVars = wrangler['vars'] as Record<string, string>;
const env = (over: Record<string, unknown> = {}) => ({ ...localVars, ...over });
const problems = (over: Record<string, unknown>) => {
  const r = parsePublicConfig(env(over));
  if (r.ok) throw new Error('expected config to be refused');
  return r.problems.join(' | ');
};

describe('public configuration', () => {
  it('accepts the committed local configuration with every write flag off and no contacts invented', () => {
    const r = parsePublicConfig(env());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.flags).toEqual({ contributions: false, suggestions: false, corrections: false, communityLocations: false });
    expect(r.config.supportEmail).toBeNull();
    expect(r.config.privacyEmail).toBeNull();
    expect(r.config.maptilerKey).toBeNull();
    expect(r.config.mapStyleId).toBe('streets-v4');
  });
  it('parses flags only from the literal strings "true"/"false" (never by truthiness)', () => {
    expect(parseBooleanFlag('true')).toBe(true);
    expect(parseBooleanFlag('false')).toBe(false);
    for (const bad of ['TRUE', 'yes', '1', '0', '', true, false, 1, null, undefined]) expect(parseBooleanFlag(bad)).toBeNull();
    expect(problems({ ENABLE_CONTRIBUTIONS: 'yes' })).toMatch(/ENABLE_CONTRIBUTIONS/);
    expect(problems({ ENABLE_SUGGESTIONS: true })).toMatch(/ENABLE_SUGGESTIONS/);
    const on = parsePublicConfig(env({ ENABLE_COMMUNITY_LOCATIONS: 'true' }));
    expect(on.ok && on.config.flags.communityLocations).toBe(true);
  });
  it('refuses placeholders and missing values (fail closed)', () => {
    expect(problems({ CITY_NAME: 'OWNER_SUPPLIED' })).toMatch(/CITY_NAME is still a placeholder/);
    expect(problems({ PUBLIC_ORIGIN: 'OWNER_SUPPLIED' })).toMatch(/PUBLIC_ORIGIN is still a placeholder/);
    expect(problems({ CITY_TIME_ZONE: undefined })).toMatch(/CITY_TIME_ZONE is missing/);
    expect(parsePublicConfig({}).ok).toBe(false);
    expect(parsePublicConfig({ APP_ENV: 'prod' }).ok).toBe(false);
  });
  it('validates origins: no paths, https outside local, and no arbitrary Host fallback', () => {
    expect(problems({ PUBLIC_ORIGIN: 'http://localhost:8787/path' })).toMatch(/origin only/);
    expect(problems({ PUBLIC_ORIGIN: 'not a url' })).toMatch(/not a valid URL/);
    expect(problems({ APP_ENV: 'production', PUBLIC_ORIGIN: 'http://example.org', ADMIN_ORIGIN: 'https://admin.example.org' })).toMatch(/https outside local/);
    expect(parsePublicConfig(env({ APP_ENV: 'production', PUBLIC_ORIGIN: 'https://example.org', ADMIN_ORIGIN: 'https://admin.example.org' })).ok).toBe(true);
  });
  it('validates the time zone, bounds and emails', () => {
    expect(problems({ CITY_TIME_ZONE: 'Mars/Base' })).toMatch(/IANA/);
    expect(problems({ CITY_BOUNDS_JSON: '[1,2,3]' })).toMatch(/CITY_BOUNDS_JSON/);
    expect(problems({ SUPPORT_EMAIL: 'not-an-email' })).toMatch(/SUPPORT_EMAIL/);
    const ok = parsePublicConfig(env({ SUPPORT_EMAIL: 'help@example.org', PRIVACY_EMAIL: '' }));
    expect(ok.ok && ok.config.supportEmail).toBe('help@example.org');
    expect(ok.ok && ok.config.privacyEmail).toBeNull();
  });
  it('treats a placeholder contact as "not supplied" instead of publishing it', () => {
    const r = parsePublicConfig(env({ SUPPORT_EMAIL: 'OWNER_SUPPLIED' }));
    expect(r.ok && r.config.supportEmail).toBeNull();
  });
});

describe('GET /api/v1/config view', () => {
  const cfg = () => {
    const r = parsePublicConfig(env({ MAPTILER_KEY: 'pk-test-fixture', TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }));
    if (!r.ok) throw new Error('config');
    return r.config;
  };
  it('contains only whitelisted public fields and reports writes as unavailable in this phase', () => {
    const v = publicConfigView(cfg(), '1.0');
    expect(v.features).toEqual({ contributions: false, suggestions: false, corrections: false, community_locations: false });
    expect(v.map).toEqual({ enabled: true, style_id: 'streets-v4', key: 'pk-test-fixture' });
    expect(v.city.bounds).toEqual([-30, 10, -29, 11]);
    const text = JSON.stringify(v);
    for (const forbidden of ['SECRET', 'HMAC', 'ADMIN_ORIGIN', 'adminOrigin', 'DB', 'STAFF', 'localhost:8788']) expect(text).not.toContain(forbidden);
  });
  it('disables the map when no key is configured', () => {
    const r = parsePublicConfig(env());
    if (!r.ok) throw new Error('config');
    expect(publicConfigView(r.config, '1.0').map).toEqual({ enabled: false, style_id: null, key: null });
  });
});

describe('sharing outside local needs a real person check', () => {
  const staging = (over: Record<string, unknown> = {}) => env({ APP_ENV: 'staging', PUBLIC_ORIGIN: 'https://map.example.org', ADMIN_ORIGIN: 'https://staff.example.org', ENABLE_CONTRIBUTIONS: 'true', ENABLE_SUGGESTIONS: 'true', ENABLE_CORRECTIONS: 'true', ENABLE_COMMUNITY_LOCATIONS: 'true', ...over });
  it('without a Turnstile site key the three visitor forms stay off, whatever the flags say; browsing and staff publishing are untouched', () => {
    for (const key of ['', 'OWNER_SUPPLIED', undefined]) {
      const r = parsePublicConfig(staging({ TURNSTILE_SITE_KEY: key }));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.config.flags).toEqual({ contributions: false, suggestions: false, corrections: false, communityLocations: true });
    }
  });
  it('with a site key they follow the flags', () => {
    const r = parsePublicConfig(staging({ TURNSTILE_SITE_KEY: 'a-real-looking-site-key' }));
    expect(r.ok && r.config.flags).toEqual({ contributions: true, suggestions: true, corrections: true, communityLocations: true });
  });
  it('local and test keep the test double (that is what the preview and the tests use)', () => {
    for (const appEnv of ['local', 'test']) {
      const r = parsePublicConfig(env({ APP_ENV: appEnv, ENABLE_CONTRIBUTIONS: 'true', TURNSTILE_SITE_KEY: '' }));
      expect(r.ok && r.config.flags.contributions).toBe(true);
    }
  });
});

