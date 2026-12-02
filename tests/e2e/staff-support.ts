// Shared by the staff and public-form browser tests: the two throw-away Workers (public + staff area over one database),
// signing in as a made-up staff member, making a brand-new published place, and sharing an experience as a visitor.
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';
import { expect, ids } from './support.ts';

export { ids };
export const STAFF = (): string => process.env['SM_STAFF_URL'] as string;
export const PUB = (): string => process.env['SM_STAFF_PUBLIC_URL'] as string;

export type Who = 'maya' | 'riley' | 'alex' | 'sam';
export const rand = (n: number): number => Math.floor(Math.random() * n);
export const tag = (): string => Math.random().toString(36).slice(2, 8);
export const dayInCity = (offsetDays = 0): string => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

export async function signIn(page: Page, who: Who, base: string = STAFF()): Promise<void> {
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: `Sign in as ${who}` }).click();
  // The sign-in page has a heading of its own: wait for the page that comes AFTER it, or a quick goto cancels the sign-in.
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Team area: preview sign-in');
}
export async function asStaff(browser: Browser, who: Who, base: string = STAFF()): Promise<{ page: Page; ctx: BrowserContext }> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, who, base);
  return { page, ctx };
}

/** A visitor shares an experience through the PUBLIC endpoint; returns the reference they would be given. */
/** A brand-new published place made through the staff API, so each test counts only its own evidence. */
export async function newPublishedPlace(page: Page, label: string): Promise<{ id: string; name: string }> {
  const name = `Fictional E2E ${label} ${tag()}`;
  const headers = { origin: STAFF(), 'content-type': 'application/json' };
  // Two Workers share one local database, which can answer "busy" for a moment under load: try again, and say what came back if it never works.
  const post = async (path: string, data: unknown): Promise<{ status: number; json: Record<string, any> }> => {
    let last = { status: 0, json: {} as Record<string, any> };
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const res = await page.request.post(`${STAFF()}${path}`, { headers, data });
      last = { status: res.status(), json: (await res.json().catch(() => ({}))) as Record<string, any> };
      if (last.status < 500 && last.status !== 429) return last;
      await new Promise((r) => setTimeout(r, 500 + attempt * 300));
    }
    return last;
  };
  const made = await post('/api/v1/locations', { name, address: '2 Test Road, Example City', category: 'library', coordinates: { longitude: -29.5 - rand(90) / 1000, latitude: 10.5 + rand(90) / 1000 } });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  const { id, version } = made.json['data'] as { id: string; version: number };
  const pub = await post(`/api/v1/locations/${id}/publication`, { expected_version: version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true });
  expect(pub.status, JSON.stringify(pub.json)).toBe(200);
  return { id, name };
}


export async function share(request: APIRequestContext, placeId: string, note: string, over: Record<string, unknown> = {}): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await request.post(`${PUB()}/api/v1/locations/${placeId}/contributions`, {
      headers: { origin: PUB(), 'content-type': 'application/json', 'cf-connecting-ip': `198.51.${rand(250) + 1}.${rand(250) + 1}` },
      data: { request_id: crypto.randomUUID(), visit_date: dayInCity(), time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: 1, exit_refuge: null }, notes: {}, facilities: {}, general_note: note, turnstile_token: 'test-pass', ...over },
    });
    if (res.status() === 202) return ((await res.json()) as { data: { receipt: string } }).data.receipt;
    if (res.status() !== 503) throw new Error(`share failed with ${res.status()}`); // 503 = paused for a moment by the pause test
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error('sharing stayed paused');
}

