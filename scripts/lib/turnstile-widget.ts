// Reading `wrangler turnstile widget ... --json` output. Pure, so the shape handling is unit-tested; the secret is returned only
// to the caller that creates the widget and is never part of anything this module prints.
export interface WidgetFacts {
  sitekey: string;
  name: string;
  domains: string[];
  mode: string;
  secret: string | null;
}

function* objects(node: unknown, depth = 0): Generator<Record<string, unknown>> {
  if (depth > 5 || typeof node !== 'object' || node === null) return;
  if (Array.isArray(node)) {
    for (const x of node) yield* objects(x, depth + 1);
    return;
  }
  yield node as Record<string, unknown>;
  for (const v of Object.values(node)) yield* objects(v, depth + 1);
}

/** Every widget found in the output, wherever it is nested. */
export function parseWidgets(text: string): WidgetFacts[] {
  const start = text.search(/[[{]/);
  if (start < 0) return [];
  let data: unknown;
  try {
    data = JSON.parse(text.slice(start));
  } catch {
    return [];
  }
  const found: WidgetFacts[] = [];
  for (const o of objects(data)) {
    if (typeof o['sitekey'] !== 'string') continue;
    const domains = Array.isArray(o['domains']) ? o['domains'].filter((d): d is string => typeof d === 'string') : [];
    found.push({ sitekey: o['sitekey'], name: typeof o['name'] === 'string' ? o['name'] : '', domains, mode: typeof o['mode'] === 'string' ? o['mode'] : '', secret: typeof o['secret'] === 'string' ? o['secret'] : null });
  }
  return found.filter((w, i) => found.findIndex((x) => x.sitekey === w.sitekey) === i);
}

/** Why a created widget is not what staging needs, or null when it is: managed mode, this one hostname and nothing else. */
export function widgetProblem(w: WidgetFacts, host: string): string | null {
  if (w.mode !== 'managed') return `the mode is "${w.mode}", expected managed`;
  if (w.domains.length !== 1 || w.domains[0] !== host) return `the allowed hostnames are [${w.domains.join(', ')}], expected only ${host}`;
  return null;
}
