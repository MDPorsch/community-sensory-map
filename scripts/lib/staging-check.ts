// Owner-run live checks of a DEPLOYED staging site (docs/STAGING.md). Read-only apart from two harmless refusals it provokes on
// purpose (a send with the test token, and a forged staff token): both must be turned away and store nothing. Pure and
// injectable, so it is unit-tested against stubs that behave like a correct deployment and like several broken ones.
export interface Probe {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Reply {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; redirect?: 'manual' }) => Promise<Reply>;

export interface CheckOptions {
  publicUrl: string;
  /** Omit while the team area is not deployed yet: only the public site is then checked. */
  adminUrl: string | null;
  fetchImpl: Fetch;
  /** The public staging address is meant to be behind controlled (invited-tester) access: signed out, it must be turned away. */
  publicRestricted?: boolean;
}

const pass = (name: string, detail: string): Probe => ({ name, ok: true, detail });
const fail = (name: string, detail: string): Probe => ({ name, ok: false, detail });
/** An answer that is NOT "you are in": a redirect to sign in, or 401/403/404/503. */
const turnedAway = (status: number): boolean => [301, 302, 303, 307, 308, 401, 403, 404, 503].includes(status);

export async function checkStaging(o: CheckOptions): Promise<Probe[]> {
  const probes: Probe[] = [];
  const base = (u: string): string => u.replace(/\/+$/, '');
  const pub = base(o.publicUrl);
  const adm = base(o.adminUrl ?? '');
  const get = async (url: string, init?: Parameters<Fetch>[1]): Promise<Reply | Error> => {
    try {
      return await o.fetchImpl(url, { redirect: 'manual', ...init });
    } catch (e) {
      return e instanceof Error ? e : new Error('request failed');
    }
  };

  if (o.publicRestricted) {
    // ---- the public site, meant to be open to invited testers only: signed out, everything must be turned away -------------------
    for (const path of ['/', '/api/v1/locations', '/suggest', '/api/v1/suggestions']) {
      const r = await get(`${pub}${path}`, path === '/api/v1/suggestions' ? { method: 'POST', headers: { origin: pub, 'content-type': 'application/json' }, body: '{}' } : undefined);
      probes.push(r instanceof Error ? fail(`Signed out, the public ${path} is turned away`, r.message) : turnedAway(r.status) ? pass(`Signed out, the public ${path} is turned away`, `HTTP ${r.status}`) : fail(`Signed out, the public ${path} is turned away`, `HTTP ${r.status}: served without an invitation.`));
    }
    const sign = await get(`${pub}/`);
    if (!(sign instanceof Error) && [301, 302, 303, 307, 308].includes(sign.status)) {
      const to = sign.headers.get('location') ?? '';
      probes.push(/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com\//i.test(to) ? pass('Signed out, visitors are sent to the Cloudflare Access sign-in', 'redirect to cloudflareaccess.com') : fail('Signed out, visitors are sent to the Cloudflare Access sign-in', 'the redirect does not go to cloudflareaccess.com'));
    }
  } else {
  let demoBanner = false;
  const home = await get(`${pub}/`);
  if (home instanceof Error) probes.push(fail('The public site answers', `Could not reach ${pub}: ${home.message}`));
  else {
    const html = await home.text();
    probes.push(home.status === 200 ? pass('The public site answers', 'HTTP 200') : fail('The public site answers', `HTTP ${home.status}`));
    demoBanner = html.includes('Demonstration version');
    probes.push(html.includes('Test version') || demoBanner ? pass('It says it is a test version', demoBanner ? 'The demonstration banner is shown' : 'The banner is shown') : fail('It says it is a test version', 'No "Test version" or "Demonstration version" banner: is APP_ENV "staging"?'));
    probes.push(!html.includes('data-mode="mock"') && !html.includes('Placeholder map') ? pass('No placeholder map', 'The page does not use the local placeholder map') : fail('No placeholder map', 'The page is using the local placeholder map: it must not reach staging.'));
    probes.push(html.includes('noindex') ? pass('Search engines are told to stay away', 'noindex is present') : fail('Search engines are told to stay away', 'No noindex on a staging page.'));
    probes.push(/max-age=\d+/.test(home.headers.get('strict-transport-security') ?? '') ? pass('HTTPS only (HSTS)', home.headers.get('strict-transport-security') ?? '') : fail('HTTPS only (HSTS)', 'No Strict-Transport-Security header.'));
    const csp = home.headers.get('content-security-policy') ?? '';
    probes.push(csp.includes("default-src 'self'") && !csp.includes('*') ? pass('Content-security-policy is strict', 'No wildcards') : fail('Content-security-policy is strict', 'Missing or contains a wildcard.'));
    probes.push(html.includes('data-key="') ? pass('A real map key is configured', 'The Explore page asks for real tiles') : fail('A real map key is configured', 'No map key: set MAPTILER_KEY (docs/MAPTILER_SETUP.md).'));
  }
  const cfg = await get(`${pub}/api/v1/config`);
  if (!(cfg instanceof Error) && cfg.status === 200) {
    const body = await cfg.text();
    probes.push(/SECRET|HMAC|STAFF|ALLOWLIST|PRIVATE/i.test(body) ? fail('The public settings hold no secret', 'A secret-looking name appears in /api/v1/config.') : pass('The public settings hold no secret', 'Only public settings are shown'));
  }

  // The test token must never be accepted (no insert, whatever the flags): a send with it is refused or the form is closed.
  const lib = await get(`${pub}/api/v1/locations`);
  let placeId = '';
  if (!(lib instanceof Error) && lib.status === 200) {
    try {
      placeId = (JSON.parse(await lib.text()) as { data?: { locations?: { id: string }[] } }).data?.locations?.[0]?.id ?? '';
    } catch {
      placeId = '';
    }
  }
  if (demoBanner && placeId !== '') {
    // A demonstration publishes simulated ratings on real places: each profile must say so wherever it shows them.
    const profile = await get(`${pub}/locations/${placeId}`);
    if (profile instanceof Error) probes.push(fail('Simulated ratings are labelled as simulated', profile.message));
    else {
      const body = await profile.text();
      probes.push(/simulated/i.test(body) && body.includes('Demonstration version') ? pass('Simulated ratings are labelled as simulated', 'The profile says "simulated" and carries the demonstration banner') : fail('Simulated ratings are labelled as simulated', 'A demonstration profile does not say its ratings are simulated.'));
    }
  }
  if (placeId !== '') {
    const send = await get(`${pub}/api/v1/locations/${placeId}/contributions`, { method: 'POST', headers: { origin: pub, 'content-type': 'application/json' }, body: JSON.stringify({ request_id: crypto.randomUUID(), visit_date: '2020-01-01', time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: null, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: 'test-pass' }) });
    probes.push(send instanceof Error ? fail('The test token is refused', send.message) : send.status !== 202 ? pass('The test token is refused', `HTTP ${send.status}: nothing was stored`) : fail('The test token is refused', 'HTTP 202: the test double is ACTIVE on staging. Remove it.'));
  }

  }

  if (o.adminUrl === null) return probes;
  // ---- the team area ----------------------------------------------------------------------------------------------------
  for (const path of ['/', '/review/contributions', '/api/v1/me', '/api/v1/queue', '/assets/css/admin.css']) {
    const r = await get(`${adm}${path}`);
    probes.push(r instanceof Error ? fail(`Signed out, ${path} is turned away`, r.message) : turnedAway(r.status) ? pass(`Signed out, ${path} is turned away`, `HTTP ${r.status}`) : fail(`Signed out, ${path} is turned away`, `HTTP ${r.status}: served without signing in.`));
  }
  const forged = await get(`${adm}/api/v1/me`, { headers: { 'cf-access-jwt-assertion': 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.AAAA' } });
  probes.push(forged instanceof Error ? fail('A forged staff token is turned away', forged.message) : turnedAway(forged.status) ? pass('A forged staff token is turned away', `HTTP ${forged.status}`) : fail('A forged staff token is turned away', `HTTP ${forged.status}: a forged token was accepted.`));
  const login = await get(`${adm}/__test/login`, { method: 'POST', headers: { origin: adm, 'content-type': 'application/x-www-form-urlencoded' }, body: 'who=anyone%40example.test' });
  probes.push(login instanceof Error ? fail('There is no preview sign-in', login.message) : login.status !== 200 && login.status !== 303 && !login.headers.get('set-cookie') ? pass('There is no preview sign-in', `HTTP ${login.status}, no cookie`) : fail('There is no preview sign-in', `HTTP ${login.status}: the preview sign-in exists on staging. It must not.`));
  const adminPage = await get(`${adm}/`);
  if (!(adminPage instanceof Error)) probes.push(/Sign in as|preview sign-in/i.test(await adminPage.text()) ? fail('No made-up staff on the sign-in page', 'The preview persona list is visible.') : pass('No made-up staff on the sign-in page', 'No persona list'));
  return probes;
}
