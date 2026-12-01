// The owner-run MapTiler key check, against a stub (nothing real is contacted and no key exists): each real-world failure
// produces the plain message the owner needs, and the key never appears in any output.
import { describe, expect, it } from 'vitest';
import { probeMaptiler, tileFor } from '../../scripts/lib/maptiler-check.ts';
import type { ProbeOptions } from '../../scripts/lib/maptiler-check.ts';

const KEY = 'SECRET-TEST-KEY';
const bounds = [-30, 10, -29, 11] as const;
type Reply = { status: number; type?: string } | Error;
function stub(own: Reply, other: Reply): { opts: ProbeOptions; seen: { url: string; origin: string }[] } {
  const seen: { url: string; origin: string }[] = [];
  const opts: ProbeOptions = {
    key: KEY, style: 'streets-v4', origin: 'https://map.example.org', bounds,
    fetchImpl: async (url, init) => {
      const origin = init.headers['origin'] ?? '';
      seen.push({ url, origin });
      const r = origin === 'https://map.example.org' ? own : other;
      if (r instanceof Error) throw r;
      return { status: r.status, headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? (r.type ?? '') : null) } };
    },
  };
  return { opts, seen };
}

describe('the MapTiler key check', () => {
  it('passes for a working key that is restricted to the site address', async () => {
    const { opts, seen } = stub({ status: 200, type: 'image/png' }, { status: 403 });
    const probes = await probeMaptiler(opts);
    expect(probes.map((p) => p.ok)).toEqual([true, true]);
    expect(seen).toHaveLength(2); // exactly two requests
    expect(seen[0]?.url).toMatch(/^https:\/\/api\.maptiler\.com\/maps\/streets-v4\/12\/\d+\/\d+\.png\?key=SECRET-TEST-KEY$/);
    expect(seen.map((s) => s.origin)).toEqual(['https://map.example.org', 'https://not-your-site.example']);
  });
  it.each([
    ['an unknown style', { status: 404 }, /style id "streets-v4" does not exist/],
    ['a key that is wrong or not allowed for the site', { status: 403 }, /allowed HTTP origins/],
    ['a used-up quota', { status: 429 }, /quota/],
    ['an unexpected answer', { status: 500 }, /Unexpected answer: HTTP 500/],
    ['a page instead of a picture', { status: 200, type: 'text/html' }, /Unexpected answer/],
  ])('explains %s in plain words', async (_n, own, message) => {
    const probes = await probeMaptiler(stub(own, { status: 403 }).opts);
    expect(probes[0]?.ok).toBe(false);
    expect(probes[0]?.detail).toMatch(message);
  });
  it('fails loudly when the key is NOT restricted (another site can use the quota)', async () => {
    const probes = await probeMaptiler(stub({ status: 200, type: 'image/png' }, { status: 200, type: 'image/png' }).opts);
    expect(probes[1]).toMatchObject({ ok: false });
    expect(probes[1]?.detail).toMatch(/NOT restricted/);
  });
  it('reports network trouble without leaking the key', async () => {
    const probes = await probeMaptiler(stub(new Error(`getaddrinfo failed for https://api.maptiler.com/?key=${KEY}`), new Error('offline')).opts);
    expect(probes.every((p) => !p.ok)).toBe(true);
    expect(JSON.stringify(probes)).not.toContain(KEY);
  });
  it('picks the tile that covers the middle of the city', () => {
    expect(tileFor(0, 0, 1)).toEqual({ x: 1, y: 1 });
    const t = tileFor(-29.5, 10.5, 12);
    expect(t.x).toBeGreaterThan(0);
    expect(t.y).toBeGreaterThan(0);
  });
});
