// Covers: the public read cache (owner decision 1 Dec 2026: at most 60 seconds, never private or pending data, never an
// error) and the intake helpers' pure parts (spec 05 caps and rate keys: no raw IP is ever a key).
import { describe, expect, it, vi } from 'vitest';
import { INTAKE_CAPS, checkCaps, originAllowed, rateKey, receiptFor, secondsUntilUtcMidnight, utcDay, utcYesterday } from '../../packages/shared/src/intake.ts';
import { MAX_TTL_SECONDS, TtlCache, cacheSeconds } from '../../packages/shared/src/ttl-cache.ts';

describe('TtlCache', () => {
  it('serves a value until it expires and then forgets it (injected clock, no sleeping)', () => {
    const c = new TtlCache<string>();
    c.set('a', 'x', 1_000, 60);
    expect(c.get('a', 1_000)).toBe('x');
    expect(c.get('a', 60_999)).toBe('x');
    expect(c.get('a', 61_000)).toBeUndefined();
    expect(c.get('a', 61_001)).toBeUndefined();
  });
  it('never keeps anything longer than 60 seconds, and 0 means off', () => {
    const c = new TtlCache<number>();
    c.set('a', 1, 0, 3600);
    expect(c.get('a', 59_999)).toBe(1);
    expect(c.get('a', 60_001)).toBeUndefined();
    c.set('b', 2, 0, 0);
    expect(c.get('b', 0)).toBeUndefined();
    c.set('c', 3, 0, -5);
    expect(c.get('c', 0)).toBeUndefined();
    expect(MAX_TTL_SECONDS).toBe(60);
  });
  it('can be cleared at once (a moderation change that must show now) and is bounded', () => {
    const c = new TtlCache<number>(2);
    c.set('a', 1, 0, 60);
    c.set('b', 2, 0, 60);
    c.set('c', 3, 0, 60);
    expect(c.get('a', 1)).toBeUndefined(); // oldest evicted
    expect([c.get('b', 1), c.get('c', 1)]).toEqual([2, 3]);
    c.clear();
    expect(c.get('b', 1)).toBeUndefined();
  });
  it('reads the configured seconds safely', () => {
    expect([undefined, '', '30', '0', '600', '-1', 'abc', '1.5', 45].map(cacheSeconds)).toEqual([60, 60, 30, 0, 60, 60, 60, 60, 45]);
  });
});

describe('the Worker cache (real handler, stub database)', () => {
  // `n` counts the expensive list reads only; the one-row version read (moderation_log) is counted separately in `versions`.
  const stub = (calls: { n: number; versions?: number; version?: number }, fail = false) => {
    return {
      prepare: (sql: string) => {
        if (fail) throw new Error('down');
        const isVersion = sql.includes('moderation_log');
        if (isVersion) calls.versions = (calls.versions ?? 0) + 1;
        else if (sql.includes('FROM observations')) calls.n += 1;
        const stmt = { bind: () => stmt, all: async () => ({ results: [] }), first: async () => (isVersion ? { v: calls.version ?? 0 } : null) };
        return stmt;
      },
    };
  };
  const env = (db: unknown, over: Record<string, string> = {}) => ({ APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787', ADMIN_ORIGIN: 'http://localhost:8788', CITY_NAME: 'X', CITY_COUNTRY: 'X', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-30,10,-29,11]', PARTNER_NAME: 'P', SUPPORT_EMAIL: '', PRIVACY_EMAIL: '', TURNSTILE_SITE_KEY: '', MAPTILER_KEY: '', MAP_STYLE_ID: 'streets-v4', ENABLE_CONTRIBUTIONS: 'false', ENABLE_SUGGESTIONS: 'false', ENABLE_CORRECTIONS: 'false', ENABLE_COMMUNITY_LOCATIONS: 'false', DB: db, ...over }) as unknown as Env;
  const fresh = async () => {
    vi.resetModules();
    return (await import('../../apps/public/src/app.ts')).handle;
  };
  const list = (handle: Awaited<ReturnType<typeof fresh>>, e: Env) => handle(new Request('https://example.test/api/v1/locations'), e);

  it('reads the database once for requests inside the window, then again after it', async () => {
    const handle = await fresh();
    const calls: { n: number; versions?: number; version?: number } = { n: 0 };
    const e = env(stub(calls));
    expect((await list(handle, e)).status).toBe(200);
    const afterFirst = calls.n;
    expect(afterFirst).toBeGreaterThan(0);
    expect((await list(handle, e)).status).toBe(200);
    expect((await handle(new Request('https://example.test/'), e)).status).toBe(200); // the page shares the same cached read
    expect(calls.n).toBe(afterFirst);
    expect(calls.versions).toBe(3); // one cheap version read per request, nothing more
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 61_000);
    expect((await list(handle, e)).status).toBe(200);
    vi.useRealTimers();
    expect(calls.n).toBeGreaterThan(afterFirst);
  });
  it('a staff change shows on the very next request: a new audit id is a new version of the public data', async () => {
    const handle = await fresh();
    const calls: { n: number; versions?: number; version?: number } = { n: 0, version: 5 };
    const e = env(stub(calls));
    await list(handle, e);
    await list(handle, e);
    expect(calls.n).toBe(1);
    calls.version = 6; // a moderator approved, published or archived something
    await list(handle, e);
    expect(calls.n).toBe(2);
    await list(handle, e);
    expect(calls.n).toBe(2);
  });
  it('can be switched off (LIST_CACHE_SECONDS=0): every request reads the database', async () => {
    const handle = await fresh();
    const calls = { n: 0 };
    const e = env(stub(calls), { LIST_CACHE_SECONDS: '0' });
    await list(handle, e);
    const one = calls.n;
    await list(handle, e);
    expect(calls.n).toBe(one * 2);
  });
  it('NEVER caches a failure: a database error is followed by a fresh read, not a stored error', async () => {
    const handle = await fresh();
    const down = await list(handle, env(stub({ n: 0 }, true)));
    expect(down.status).toBe(503);
    const calls = { n: 0 };
    const up = await list(handle, env(stub(calls)));
    expect(up.status).toBe(200);
    expect(calls.n).toBeGreaterThan(0);
  });
  it('keeps the browser cache policy unchanged (the 60 seconds is server-side only)', async () => {
    const handle = await fresh();
    const res = await list(handle, env(stub({ n: 0 })));
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });
});

describe('intake helpers', () => {
  it('rate keys are HMACs: deterministic per secret, different per secret and scope, never containing the raw value', async () => {
    const a = await rateKey('secret-one', 'ip', '203.0.113.9');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(await rateKey('secret-one', 'ip', '203.0.113.9'));
    expect(a).not.toBe(await rateKey('secret-two', 'ip', '203.0.113.9'));
    expect(a).not.toBe(await rateKey('secret-one', 'ip-location', '203.0.113.9'));
    expect(a).not.toContain('203');
  });
  it('buckets by UTC day and says how long until the cap resets', () => {
    const t = new Date('2026-12-01T23:30:00Z');
    expect(utcDay(t)).toBe('2026-12-01');
    expect(utcYesterday(t)).toBe('2026-11-30');
    expect(secondsUntilUtcMidnight(t)).toBe(1800);
    expect(secondsUntilUtcMidnight(new Date('2026-12-01T00:00:00Z'))).toBe(86_400);
  });
  it('requires the exact configured origin; a missing one is refused', () => {
    expect(originAllowed('https://a.example', 'https://a.example')).toBe(true);
    expect(originAllowed(null, 'https://a.example')).toBe(false);
    expect(originAllowed('https://a.example.evil', 'https://a.example')).toBe(false);
    expect(originAllowed('https://a.example', '')).toBe(false);
  });
  it('gives a short receipt and enforces the spec caps', () => {
    expect(receiptFor('0f3a9c1e-0000-4000-8000-1234567890ab')).toBe('567890AB');
    expect(INTAKE_CAPS).toMatchObject({ perDay: 50, perKeyDay: 10, perKeyLocationDay: 3, maxPending: 100, maxBodyBytes: 16384 });
    expect(checkCaps({ site: 0, key: 0, keyLocation: 2 })).toEqual({ ok: true });
    expect(checkCaps({ site: 50, key: 0, keyLocation: 0 })).toEqual({ ok: false, which: 'site' });
    expect(checkCaps({ site: 0, key: 10, keyLocation: 0 })).toEqual({ ok: false, which: 'key' });
    expect(checkCaps({ site: 0, key: 0, keyLocation: 3 })).toEqual({ ok: false, which: 'key-location' });
  });
});
