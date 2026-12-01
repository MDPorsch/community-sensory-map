// A tiny time-to-live cache for PUBLIC read models (owner decision 1 Dec 2026: a public cache of at most 60 seconds).
// It lives in one Worker isolate, holds only what the public read functions return (published places and approved
// observations: never pending, rejected or private data, never an error), is keyed by the city-local date (so the
// 365-day window never straddles midnight), and is bounded. The clock is passed in, so tests need no sleeping.
export const MAX_TTL_SECONDS = 60;

export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();
  private readonly maxEntries: number;
  constructor(maxEntries = 4) {
    this.maxEntries = maxEntries;
  }

  get(key: string, nowMs: number): T | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.expires <= nowMs) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: T, nowMs: number, ttlSeconds: number): void {
    const ttl = Math.min(Math.max(0, ttlSeconds), MAX_TTL_SECONDS);
    if (ttl === 0) return;
    this.entries.delete(key);
    this.entries.set(key, { value, expires: nowMs + ttl * 1000 });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value as string);
  }

  /** Called when a moderation change must show immediately (best effort: other isolates expire within the TTL). */
  clear(): void {
    this.entries.clear();
  }
}

/** Seconds from configuration: default 60, never more than 60, 0 switches the cache off, junk falls back to the default. */
export function cacheSeconds(raw: unknown): number {
  if (raw === undefined || raw === '') return MAX_TTL_SECONDS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_TTL_SECONDS) : MAX_TTL_SECONDS;
}
