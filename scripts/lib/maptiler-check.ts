// A small, owner-run check of a real MapTiler key (spec 05: keys restricted by site address; spec 02: graceful failure).
// Pure and injectable so it is unit-tested against a stub; the command (scripts/check-maptiler.ts) is what the owner runs.
// It makes two tile requests against the owner's own quota and never prints the key.
export interface Probe {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ProbeOptions {
  key: string;
  style: string;
  /** The exact public site address the key is restricted to, for example https://map.example.org */
  origin: string;
  /** [west, south, east, north] */
  bounds: readonly [number, number, number, number];
  fetchImpl: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null } }>;
}

const ZOOM = 12;
export function tileFor(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x, y };
}

const redact = (s: string, key: string): string => s.split(key).join('[key]');

export async function probeMaptiler(o: ProbeOptions): Promise<Probe[]> {
  const [west, south, east, north] = o.bounds;
  const { x, y } = tileFor((west + east) / 2, (south + north) / 2, ZOOM);
  const url = `https://api.maptiler.com/maps/${encodeURIComponent(o.style)}/${ZOOM}/${x}/${y}.png?key=${encodeURIComponent(o.key)}`;
  const get = async (origin: string): Promise<{ status: number; type: string } | { error: string }> => {
    try {
      const r = await o.fetchImpl(url, { headers: { origin, referer: `${origin}/` }, signal: AbortSignal.timeout(10_000) });
      return { status: r.status, type: r.headers.get('content-type') ?? '' };
    } catch (e) {
      return { error: redact(e instanceof Error ? e.message : 'request failed', o.key) };
    }
  };

  const probes: Probe[] = [];
  const own = await get(o.origin);
  if ('error' in own) probes.push({ name: 'A tile loads for your site', ok: false, detail: `Could not reach MapTiler: ${own.error}` });
  else if (own.status === 200 && own.type.startsWith('image/')) probes.push({ name: 'A tile loads for your site', ok: true, detail: `HTTP 200, ${own.type}, style "${o.style}"` });
  else if (own.status === 404) probes.push({ name: 'A tile loads for your site', ok: false, detail: `HTTP 404: the style id "${o.style}" does not exist. Check MAP_STYLE_ID against the maps listed in your MapTiler account.` });
  else if (own.status === 401 || own.status === 403) probes.push({ name: 'A tile loads for your site', ok: false, detail: `HTTP ${own.status}: the key is not valid, or ${o.origin} is not in its allowed HTTP origins.` });
  else if (own.status === 429) probes.push({ name: 'A tile loads for your site', ok: false, detail: 'HTTP 429: the monthly quota for this key is used up.' });
  else probes.push({ name: 'A tile loads for your site', ok: false, detail: `Unexpected answer: HTTP ${own.status}.` });

  const other = await get('https://not-your-site.example');
  if ('error' in other) probes.push({ name: 'The key refuses other sites', ok: false, detail: `Could not reach MapTiler: ${other.error}` });
  else if (other.status === 401 || other.status === 403) probes.push({ name: 'The key refuses other sites', ok: true, detail: `HTTP ${other.status} for a different site address, as it should be.` });
  else if (other.status === 200) probes.push({ name: 'The key refuses other sites', ok: false, detail: 'HTTP 200 for a different site address: the key is NOT restricted. In MapTiler, add your site under Allowed HTTP origins so nobody else can use your quota.' });
  else probes.push({ name: 'The key refuses other sites', ok: false, detail: `Unexpected answer: HTTP ${other.status}.` });
  return probes;
}
