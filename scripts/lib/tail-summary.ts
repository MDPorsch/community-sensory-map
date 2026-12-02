// Summarises `wrangler tail --format json` output into CPU-time figures (docs/STAGING.md, measuring Worker CPU on staging).
// Cloudflare documents CPU time for Workers logs, Logpush and Tail Workers; the exact field name in `wrangler tail` JSON is NOT
// confirmed, so this looks for any numeric field whose name contains "cpu" (case-insensitive) and says which one it used.
export interface PathStats {
  n: number;
  p50: number;
  p95: number;
  max: number;
}

export interface TailSummary {
  events: number;
  withCpu: number;
  field: string | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
  errors: number;
  overLimit: number;
  /** The same figures per page (place ids folded together), for requests whose URL is known. */
  byPath: Record<string, PathStats>;
}

function find(node: unknown, depth = 0): { name: string; value: number } | null {
  if (depth > 4 || typeof node !== 'object' || node === null) return null;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (/^cpu/i.test(k) || /cpu/i.test(k)) if (typeof v === 'number' && Number.isFinite(v)) return { name: k, value: v };
  }
  for (const v of Object.values(node as Record<string, unknown>)) {
    const r = find(v, depth + 1);
    if (r) return r;
  }
  return null;
}
const pct = (xs: number[], p: number): number => xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] as number;

/** Every top-level JSON object in the text, whether printed one per line or spread over many lines; other text is ignored. */
export function* jsonObjects(text: string): Generator<unknown> {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"' && depth > 0) inString = true;
    else if (c === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (c === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        try {
          yield JSON.parse(text.slice(start, i + 1));
        } catch {
          /* not JSON: skip */
        }
      }
    }
  }
}

const pageOf = (e: unknown): string | null => {
  const url = ((e as { event?: { request?: { url?: unknown } } }).event?.request?.url ?? null) as string | null;
  if (typeof url !== 'string') return null;
  try {
    return new URL(url).pathname.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, ':id');
  } catch {
    return null;
  }
};

/** `limitMs` is the plan's CPU limit per request (10 on the free plan). */
export function summariseTail(lines: Iterable<string>, limitMs = 10): TailSummary {
  const cpu: number[] = [];
  const perPath = new Map<string, number[]>();
  let events = 0;
  let errors = 0;
  let field: string | null = null;
  for (const e of jsonObjects([...lines].join('\n'))) {
    events += 1;
    const outcome = (e as { outcome?: unknown }).outcome;
    if (typeof outcome === 'string' && outcome !== 'ok') errors += 1;
    const f = find(e);
    if (f) {
      field ??= f.name;
      cpu.push(f.value);
      const page = pageOf(e);
      if (page) perPath.set(page, [...(perPath.get(page) ?? []), f.value]);
    }
  }
  cpu.sort((a, b) => a - b);
  const byPath: Record<string, PathStats> = {};
  for (const [page, xs] of perPath) {
    xs.sort((a, b) => a - b);
    byPath[page] = { n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), max: xs[xs.length - 1] as number };
  }
  return { events, withCpu: cpu.length, field, p50: cpu.length ? pct(cpu, 50) : null, p95: cpu.length ? pct(cpu, 95) : null, max: cpu.length ? (cpu[cpu.length - 1] as number) : null, errors, overLimit: cpu.filter((x) => x > limitMs).length, byPath };
}
