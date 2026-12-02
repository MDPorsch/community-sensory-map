// Summarises `wrangler tail --format json` output into CPU-time figures (docs/STAGING.md, measuring Worker CPU on staging).
// Cloudflare documents CPU time for Workers logs, Logpush and Tail Workers; the exact field name in `wrangler tail` JSON is NOT
// confirmed, so this looks for any numeric field whose name contains "cpu" (case-insensitive) and says which one it used.
export interface TailSummary {
  events: number;
  withCpu: number;
  field: string | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
  errors: number;
  overLimit: number;
}

function find(node: unknown, depth = 0): { name: string; value: number } | null {
  if (depth > 4 || typeof node !== 'object' || node === null) return null;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (/cpu/i.test(k) && typeof v === 'number' && Number.isFinite(v)) return { name: k, value: v };
  }
  for (const v of Object.values(node as Record<string, unknown>)) {
    const r = find(v, depth + 1);
    if (r) return r;
  }
  return null;
}
const pct = (xs: number[], p: number): number => xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] as number;

/** `limitMs` is the plan's CPU limit per request (10 on the free plan). */
export function summariseTail(lines: Iterable<string>, limitMs = 10): TailSummary {
  const cpu: number[] = [];
  let events = 0;
  let errors = 0;
  let field: string | null = null;
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    let e: unknown;
    try {
      e = JSON.parse(t);
    } catch {
      continue;
    }
    events += 1;
    const outcome = (e as { outcome?: unknown }).outcome;
    if (typeof outcome === 'string' && outcome !== 'ok') errors += 1;
    const f = find(e);
    if (f) {
      field ??= f.name;
      cpu.push(f.value);
    }
  }
  cpu.sort((a, b) => a - b);
  return { events, withCpu: cpu.length, field, p50: cpu.length ? pct(cpu, 50) : null, p95: cpu.length ? pct(cpu, 95) : null, max: cpu.length ? (cpu[cpu.length - 1] as number) : null, errors, overLimit: cpu.filter((x) => x > limitMs).length };
}
