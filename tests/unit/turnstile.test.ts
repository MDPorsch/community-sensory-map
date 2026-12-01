// Turnstile verification (spec 05): answers must be for THIS site and THIS form, the visitor's address is never sent to
// Cloudflare, the test double exists only locally, and a missing secret outside local fails closed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_DOUBLE_TOKEN, verifyTurnstile } from '../../apps/public/src/turnstile.ts';

const expected = { hostname: 'map.example.org', action: 'contribute' };
const withSecret = { TURNSTILE_SECRET: 'a-secret' };

function fetchReturns(body: unknown, ok = true): { calls: { url: string; form: FormData }[] } {
  const calls: { url: string; form: FormData }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: FormData }) => {
    calls.push({ url, form: init.body });
    return { ok, json: async () => body };
  });
  return { calls };
}
afterEach(() => vi.unstubAllGlobals());

describe('with a secret configured', () => {
  it('accepts an answer issued for this site and this form, and sends only the secret and the response', async () => {
    const { calls } = fetchReturns({ success: true, hostname: 'map.example.org', action: 'contribute' });
    expect(await verifyTurnstile('tok', withSecret, 'production', expected)).toBe('ok');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect([...calls[0]!.form.keys()].sort()).toEqual(['response', 'secret']); // no remoteip: the visitor's address stays here
  });
  it.each([
    ['another site', { success: true, hostname: 'evil.example', action: 'contribute' }],
    ['another form', { success: true, hostname: 'map.example.org', action: 'suggest' }],
    ['no hostname', { success: true, action: 'contribute' }],
    ['no action', { success: true, hostname: 'map.example.org' }],
    ['a failed check', { success: false, hostname: 'map.example.org', action: 'contribute' }],
    ['nothing useful', {}],
  ])('refuses %s', async (_name, body) => {
    fetchReturns(body);
    expect(await verifyTurnstile('tok', withSecret, 'production', expected)).toBe('failed');
  });
  it('says "unavailable" (not "failed") when Cloudflare cannot be reached or answers with an error', async () => {
    fetchReturns({}, false);
    expect(await verifyTurnstile('tok', withSecret, 'production', expected)).toBe('unavailable');
    vi.stubGlobal('fetch', async () => {
      throw new Error('network');
    });
    expect(await verifyTurnstile('tok', withSecret, 'production', expected)).toBe('unavailable');
  });
});

describe('without a secret', () => {
  it('the test double accepts exactly one token, locally only', async () => {
    for (const appEnv of ['local', 'test']) {
      expect(await verifyTurnstile(TEST_DOUBLE_TOKEN, {}, appEnv, expected)).toBe('ok');
      expect(await verifyTurnstile('anything-else', {}, appEnv, expected)).toBe('failed');
    }
  });
  it('staging and production refuse: the check can never be bypassed there', async () => {
    for (const appEnv of ['staging', 'production', 'unknown']) {
      expect(await verifyTurnstile(TEST_DOUBLE_TOKEN, {}, appEnv, expected)).toBe('unavailable');
      expect(await verifyTurnstile(TEST_DOUBLE_TOKEN, { TURNSTILE_SECRET: 'OWNER_SUPPLIED' }, appEnv, expected)).toBe('unavailable');
    }
  });
});
