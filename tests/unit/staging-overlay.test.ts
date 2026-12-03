// The staging configuration layer: owner-specific values live outside the repository, are checked before anything remote is
// touched, can never carry a secret or point staging at production, and are laid over a COPY of the committed configuration.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';
import { awaitingAccess, overlay, parseEnvFile, planText, verifyStaging } from '../../scripts/lib/staging-overlay.ts';
import type { Which } from '../../scripts/lib/staging-overlay.ts';

const load = (rel: string) => parseJsonc(readFileSync(resolve(import.meta.dirname, '../..', rel), 'utf8')) as Record<string, Json>;
const configs: Record<Which, Record<string, Json>> = { public: load('apps/public/wrangler.jsonc'), admin: load('apps/admin/wrangler.jsonc') };
const TODAY = '2026-12-02';

const full: Record<string, string> = {
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  STAGING_D1_ID: '11111111-2222-3333-4444-555555555555',
  PUBLIC_ORIGIN: 'https://sensory-map-staging.example-sub.workers.dev',
  ADMIN_ORIGIN: 'https://sensory-map-admin-staging.example-sub.workers.dev',
  CITY_NAME: 'Exampletown', CITY_COUNTRY: 'Exampleland', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-0.2,51.45,-0.05,51.55]',
  PARTNER_NAME: 'Example Partner', SUPPORT_EMAIL: 'support@example.org', PRIVACY_EMAIL: 'privacy@example.org',
  TURNSTILE_SITE_KEY: '', MAPTILER_KEY: 'pk-example', ACCESS_ISSUER: 'https://team.cloudflareaccess.com', ACCESS_AUD: 'aud-tag',
};
const problems = (over: Record<string, string>): string => verifyStaging(configs, { ...full, ...over }, TODAY).map((i) => i.message).join(' | ');

describe('the staging values file', () => {
  it('reads KEY=VALUE lines, ignoring comments and blanks, and strips matching quotes', () => {
    expect(parseEnvFile("# comment\n\nA=1\nB = \"two words\"\nC='x'\nD=\nE=a=b\nnot a pair\n")).toEqual({ A: '1', B: 'two words', C: 'x', D: '', E: 'a=b' });
  });
  it('accepts a complete, correct set', () => {
    expect(verifyStaging(configs, full, TODAY)).toEqual([]);
  });
  it('refuses a secret in the file, whatever it is called', () => {
    for (const k of ['TURNSTILE_SECRET', 'RATE_HMAC_SECRET', 'STAFF_ALLOWLIST_JSON', 'CLOUDFLARE_API_TOKEN', 'ACCESS_TEST_JWKS', 'SOME_PASSWORD']) expect(problems({ [k]: 'x' }), k).toMatch(/secret|not a setting/);
    expect(problems({ TURNSTILE_SECRET: 'x' })).toContain('Secrets never go in this file');
  });
  it('refuses to set APP_ENV and anything that is not a staging setting', () => {
    expect(problems({ APP_ENV: 'production' })).toMatch(/always "staging"/);
    expect(problems({ SURPRISE: '1' })).toMatch(/not a setting of either staging Worker/);
  });
  it('refuses staging addresses that are not the staging Workers own, so staging cannot point at production', () => {
    expect(problems({ PUBLIC_ORIGIN: 'https://sensory-map.example-sub.workers.dev' })).toMatch(/staging must not use production addresses/);
    expect(problems({ ADMIN_ORIGIN: 'https://sensory-map-staging.example-sub.workers.dev' })).toMatch(/must be the sensory-map-admin-staging Worker/);
    expect(problems({ PUBLIC_ORIGIN: 'https://map.example.org' })).toMatch(/workers\.dev/);
    expect(problems({ PUBLIC_ORIGIN: 'http://sensory-map-staging.example-sub.workers.dev' })).toMatch(/https address with no path/);
    expect(problems({ PUBLIC_ORIGIN: 'https://sensory-map-staging.example-sub.workers.dev/path' })).toMatch(/no path/);
  });
  it('checks the identifiers, the switches and the bounds', () => {
    expect(problems({ CLOUDFLARE_ACCOUNT_ID: 'nope' })).toMatch(/32 hexadecimal/);
    expect(problems({ STAGING_D1_ID: 'nope' })).toMatch(/UUID/);
    expect(problems({ ENABLE_CONTRIBUTIONS: 'yes' })).toMatch(/exactly "true" or "false"/);
    expect(problems({ CITY_BOUNDS_JSON: '[1,2,3]' })).toMatch(/west,south,east,north/);
    expect(problems({ CITY_BOUNDS_JSON: '[5,0,1,1]' })).toMatch(/west < east/);
    expect(problems({ CITY_BOUNDS_JSON: 'nope' })).toMatch(/JSON/);
    expect(problems({ CITY_NAME: '' })).toMatch(/CITY_NAME: is empty/);
  });
  it('says plainly when a visitor switch would do nothing for want of a Turnstile key', () => {
    expect(problems({ ENABLE_SUGGESTIONS: 'true', TURNSTILE_SITE_KEY: '', PUBLIC_ACCESS_RESTRICTED: 'true' })).toMatch(/ENABLE_SUGGESTIONS would stay off without a TURNSTILE_SITE_KEY/);
    expect(problems({ ENABLE_SUGGESTIONS: 'true', TURNSTILE_SITE_KEY: 'k', PUBLIC_ACCESS_RESTRICTED: 'true' })).toBe('');
  });
  it('keeps visitor sending off until controlled tester access is verified: a person check is not an invitation', () => {
    for (const flag of ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS']) {
      expect(problems({ [flag]: 'true', TURNSTILE_SITE_KEY: 'k' }), flag).toMatch(/must stay "false" until controlled tester access exists and is verified/);
      expect(problems({ [flag]: 'true', TURNSTILE_SITE_KEY: 'k', PUBLIC_ACCESS_RESTRICTED: 'false' }), flag).toMatch(/must stay "false"/);
      expect(problems({ [flag]: 'true', TURNSTILE_SITE_KEY: 'k', PUBLIC_ACCESS_RESTRICTED: 'true' }), flag).toBe('');
    }
    expect(problems({ PUBLIC_ACCESS_RESTRICTED: 'maybe' })).toMatch(/exactly "true" or "false"/);
    // publishing places that have not been officially assessed is staff work, not visitor sending: it does not need this
    expect(problems({ ENABLE_COMMUNITY_LOCATIONS: 'true' })).toBe('');
  });
  it('reports every placeholder still left (nothing can be deployed with one)', () => {
    const partial = problems({ CITY_NAME: undefined as never, STAGING_D1_ID: undefined as never });
    expect(partial).toMatch(/placeholder/);
  });
});

describe('deploying the public site first', () => {
  const noAccess = { ...full, ACCESS_ISSUER: undefined as never, ACCESS_AUD: undefined as never };
  const withoutTeamArea = Object.fromEntries(Object.entries(noAccess).filter(([, v]) => v !== undefined)) as Record<string, string>;
  const messages = (scope: 'public' | 'admin' | 'both') => verifyStaging(configs, withoutTeamArea, TODAY, scope).map((i) => `${i.where}: ${i.message}`).join(' | ');
  it('needs nothing from the team area: no Access issuer or audience', () => {
    expect(messages('public')).toBe('');
  });
  it('but the team area itself, or everything, still needs them', () => {
    expect(messages('admin')).toMatch(/ACCESS_ISSUER is still a placeholder/);
    expect(messages('both')).toMatch(/ACCESS_AUD is still a placeholder/);
  });
  it('still refuses a placeholder that the public site does need', () => {
    const missingCity = Object.fromEntries(Object.entries(withoutTeamArea).filter(([k]) => k !== 'CITY_BOUNDS_JSON'));
    expect(verifyStaging(configs, missingCity, TODAY, 'public').map((i) => i.message).join(' | ')).toMatch(/CITY_BOUNDS_JSON is still a placeholder/);
  });
});

describe('deploying the team area before its Access values exist', () => {
  const noAccess = Object.fromEntries(Object.entries(full).filter(([k]) => !k.startsWith('ACCESS_')));
  const text = (v: Record<string, string>, awaiting: boolean) => verifyStaging(configs, v, TODAY, 'both', { awaitingAccess: awaiting }).map((i) => i.message).join(' | ');
  it('is refused as before unless that is asked for explicitly', () => {
    expect(text(noAccess, false)).toMatch(/ACCESS_ISSUER is still a placeholder/);
    expect(text(awaitingAccess(noAccess), false)).toMatch(/ACCESS_ISSUER: is empty/);
  });
  it('is allowed when asked for, by leaving the two settings EMPTY: nothing is invented', () => {
    expect(awaitingAccess(noAccess)).toMatchObject({ ACCESS_ISSUER: '', ACCESS_AUD: '' });
    expect(text(awaitingAccess(noAccess), true)).toBe('');
  });
  it('never overrides a value the owner supplied', () => {
    expect(awaitingAccess(full)).toMatchObject({ ACCESS_ISSUER: 'https://team.cloudflareaccess.com', ACCESS_AUD: 'aud-tag' });
  });
  it('still refuses everything else that is wrong while waiting', () => {
    expect(text(awaitingAccess({ ...noAccess, PUBLIC_ORIGIN: 'https://sensory-map.example-sub.workers.dev' }), true)).toMatch(/staging must not use production addresses/);
  });
});

describe('laying the values over the configuration', () => {
  it('switches the hosted demonstration on from staging.env only, in the generated staging block, never in production or the committed file', () => {
    const vars = (c: Record<string, Json>, name: string) => (((c['env'] as Record<string, Json>)[name] as Record<string, Json>)['vars'] as Record<string, string>);
    for (const which of ['public', 'admin'] as const) {
      expect(vars(overlay(configs[which], full), 'staging')['DEMO_MODE']).toBeUndefined();
      const on = overlay(configs[which], { ...full, DEMO_MODE: 'true' });
      expect(vars(on, 'staging')['DEMO_MODE']).toBe('true');
      expect(vars(on, 'staging')['APP_ENV']).toBe('staging');
      expect(vars(on, 'production')['DEMO_MODE']).toBeUndefined();
      expect(JSON.stringify(configs[which])).not.toMatch(/DEMO_MODE/);
    }
    expect(problems({ DEMO_MODE: 'true' })).toBe('');
    expect(problems({ DEMO_MODE: 'yes' })).toMatch(/DEMO_MODE: must be exactly "true" or "false"/);
  });
  it('fills the staging blocks of a COPY: the committed configuration is untouched', () => {
    const before = JSON.stringify(configs.public);
    const filled = overlay(configs.public, full);
    expect(JSON.stringify(configs.public)).toBe(before);
    const block = (c: Record<string, Json>) => ((c['env'] as Record<string, Json>)['staging'] as Record<string, Json>);
    const vars = block(filled)['vars'] as Record<string, string>;
    expect(vars['PUBLIC_ORIGIN']).toBe(full['PUBLIC_ORIGIN']);
    expect(vars['APP_ENV']).toBe('staging');
    expect(vars['ENABLE_CONTRIBUTIONS']).toBe('false');
    expect((block(filled)['d1_databases'] as Record<string, string>[])[0]?.['database_id']).toBe(full['STAGING_D1_ID']);
    // production and the local block are never touched
    expect(JSON.stringify((filled['env'] as Record<string, Json>)['production'])).toBe(JSON.stringify((configs.public['env'] as Record<string, Json>)['production']));
    expect(JSON.stringify(filled['vars'])).toBe(JSON.stringify(configs.public['vars']));
  });
  it('only sets settings the Worker actually has (the admin Worker gets no map key)', () => {
    const vars = ((overlay(configs.admin, full)['env'] as Record<string, Json>)['staging'] as Record<string, Json>)['vars'] as Record<string, string>;
    expect(vars['MAPTILER_KEY']).toBeUndefined();
    expect(vars['ACCESS_AUD']).toBe('aud-tag');
    expect(vars['CLOUDFLARE_ACCOUNT_ID']).toBeUndefined(); // the account is for checking, never written into a Worker
  });
});

describe('the proposal', () => {
  it('says what would be created, shows what is missing, and that every visitor switch is off', () => {
    const text = planText(configs, { PUBLIC_ORIGIN: full['PUBLIC_ORIGIN'] as string });
    expect(text).toContain('nothing below has been created or deployed');
    expect(text).toContain('D1 database  sensory-map-staging');
    expect(text).toContain('(not set yet)');
    expect(text).toContain('All visitor-facing switches stay OFF.');
    expect(text).toContain('Not created: production Workers, production database');
    expect(text).not.toMatch(/secret value|BEGIN|eyJ/);
  });
  it('shouts when the owner has switched something on', () => {
    expect(planText(configs, { ...full, ENABLE_COMMUNITY_LOCATIONS: 'true' })).toContain('SWITCHED ON for staging by your file: ENABLE_COMMUNITY_LOCATIONS');
  });
});
