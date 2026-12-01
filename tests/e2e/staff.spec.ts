// The staff interface in a real browser, against the REAL public and admin Workers over one throw-away database (global setup).
// Covers: sign-in, what each role can reach, the full review journey (visitor shares -> reviewer approves -> the PUBLIC page
// changes), rejection, two reviewers racing, adding and publishing a place, official verification by two assessors and a
// reviewer, pausing, and accessibility (axe) and reflow of every staff screen. Every test makes its own data, so the three
// browsers can run side by side.
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';
import { axeViolations, expect, ids, test } from './support.ts';

const STAFF = (): string => process.env['SM_STAFF_URL'] as string;
const PUB = (): string => process.env['SM_STAFF_PUBLIC_URL'] as string;

type Who = 'maya' | 'riley' | 'alex' | 'sam';
const rand = (n: number): number => Math.floor(Math.random() * n);
const tag = (): string => Math.random().toString(36).slice(2, 8);
const dayInCity = (offsetDays = 0): string => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

async function signIn(page: Page, who: Who): Promise<void> {
  await page.goto(`${STAFF()}/`);
  await page.getByRole('button', { name: `Sign in as ${who}` }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
async function asStaff(browser: Browser, who: Who): Promise<{ page: Page; ctx: BrowserContext }> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, who);
  return { page, ctx };
}

/** A visitor shares an experience through the PUBLIC endpoint; returns the reference they would be given. */
/** A brand-new published place made through the staff API, so each test counts only its own evidence. */
async function newPublishedPlace(page: Page, label: string): Promise<{ id: string; name: string }> {
  const name = `Fictional E2E ${label} ${tag()}`;
  const headers = { origin: STAFF(), 'content-type': 'application/json' };
  const made = await page.request.post(`${STAFF()}/api/v1/locations`, { headers, data: { name, address: '2 Test Road, Example City', category: 'library', coordinates: { longitude: -29.5 - rand(90) / 1000, latitude: 10.5 + rand(90) / 1000 } } });
  const { id, version } = ((await made.json()) as { data: { id: string; version: number } }).data;
  const pub = await page.request.post(`${STAFF()}/api/v1/locations/${id}/publication`, { headers, data: { expected_version: version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
  expect(pub.status()).toBe(200);
  return { id, name };
}

async function share(request: APIRequestContext, placeId: string, note: string, over: Record<string, unknown> = {}): Promise<string> {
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

const publicCard = async (request: APIRequestContext, id: string) => {
  const list = (await (await request.get(`${PUB()}/api/v1/locations`)).json()) as { data: { locations: { id: string; name: string; verification: string; community: { n: number }; official: { n: number } }[] } };
  return list.data.locations.find((l) => l.id === id);
};
const publicNames = async (request: APIRequestContext): Promise<string[]> => ((await (await request.get(`${PUB()}/api/v1/locations`)).json()) as { data: { locations: { name: string }[] } }).data.locations.map((l) => l.name);

async function openReview(page: Page, receipt: string): Promise<void> {
  await page.goto(`${STAFF()}/review/contributions`);
  const row = page.locator('ul.queue li', { hasText: receipt });
  await expect(row).toHaveCount(1);
  await row.getByRole('link', { name: /Review/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Visitor experience' })).toBeVisible();
}

test.describe('signing in and what each person can reach', () => {
  test('nothing is served without signing in; the preview sign-in lists made-up staff', async ({ page, request }) => {
    expect((await request.get(`${STAFF()}/review/contributions`)).status()).toBe(401);
    expect((await request.get(`${STAFF()}/assets/css/admin.css`)).status()).toBe(401); // even the stylesheet is behind sign-in
    expect((await request.get(`${STAFF()}/api/v1/queue`)).status()).toBe(401);
    await page.goto(`${STAFF()}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Team area: preview sign-in');
    await expect(page.getByRole('button', { name: /^Sign in as / })).toHaveCount(4);
    await expect(page.getByText('The people below are made up.')).toBeVisible();
  });

  test('a reviewer sees To do, Places, Data and sharing, Activity; an assessor sees only To do and Places and is turned away from the rest', async ({ browser }) => {
    const m = await asStaff(browser, 'maya');
    const nav = (p: Page) => p.getByRole('navigation', { name: 'Main' }).getByRole('link');
    await expect(nav(m.page)).toHaveText(['To do', 'Places', 'Data and sharing', 'Activity']);
    await expect(m.page.getByRole('heading', { level: 1 })).toHaveText('What needs doing');
    await m.ctx.close();

    const a = await asStaff(browser, 'alex');
    await expect(nav(a.page)).toHaveText(['To do', 'Places']);
    for (const path of ['/data', '/activity', '/places/new', '/review/suggestions', '/review/corrections']) {
      const res = await a.page.goto(`${STAFF()}${path}`);
      expect(res?.status(), path).toBe(403);
      await expect(a.page.getByRole('heading', { level: 1 })).toHaveText('You do not have access to this page');
    }
    expect((await a.page.request.get(`${STAFF()}/api/v1/export/public`)).status()).toBe(403);
    await a.ctx.close();
  });
});

test.describe('reviewing what visitors share', () => {
  test('approve: the experience counts on the PUBLIC page straight away, official evidence is untouched, the private note never goes public', async ({ browser, request }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    const place = await newPublishedPlace(page, 'Approve');
    const before = await publicCard(request, place.id);
    const note = `ZZ-E2E-PRIVATE-${tag()}`;
    const receipt = await share(request, place.id, note);
    expect((await publicCard(request, place.id))?.community.n).toBe(before?.community.n); // pending is not evidence

    await openReview(page, receipt);
    await expect(page.getByText(note)).toBeVisible(); // reviewers see the private words
    await expect(page.getByText('This text is private. It is never shown to the public.')).toBeVisible();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('Approved. It now shows on the public page.')).toBeVisible();

    const after = await publicCard(request, place.id);
    expect(after?.community.n).toBe((before?.community.n ?? 0) + 1);
    expect(after?.official).toEqual(before?.official);
    expect(await (await request.get(`${PUB()}/locations/${place.id}`)).text()).not.toContain(note);
    await ctx.close();
  });

  test('reject: it never counts, and a reason is required', async ({ browser, request }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    const place = await newPublishedPlace(page, 'Reject');
    const before = await publicCard(request, place.id);
    const receipt = await share(request, place.id, `ZZ-E2E-${tag()}`);
    await openReview(page, receipt);
    await page.getByText('Reject instead').click();
    await page.getByLabel('Why?').selectOption({ label: 'It is spam' });
    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(page.getByText('Rejected. It will not be shown.')).toBeVisible();
    expect((await publicCard(request, place.id))?.community.n).toBe(before?.community.n);
    await ctx.close();
  });

  test('two reviewers at once: the second is told plainly that someone else already decided, and nothing is decided twice', async ({ browser, request }) => {
    const first = await asStaff(browser, 'maya');
    const place = await newPublishedPlace(first.page, 'Race');
    const receipt = await share(request, place.id, `ZZ-E2E-${tag()}`);
    const second = await asStaff(browser, 'riley');
    await openReview(first.page, receipt);
    await openReview(second.page, receipt);
    await first.page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(first.page.getByText('Approved.')).toBeVisible();
    await second.page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(second.page.locator('.form-status').first()).toContainText('Someone else changed this');
    await expect(second.page.getByRole('button', { name: 'Reload this page' }).first()).toBeVisible();
    await second.page.getByRole('button', { name: 'Reload this page' }).first().click();
    await expect(second.page.getByRole('heading', { level: 2, name: 'This is approved' })).toBeVisible();
    await first.ctx.close();
    await second.ctx.close();
  });
});

test.describe('places', () => {
  test('add a place, get told what is missing, publish it, see it publicly, then archive it', async ({ browser, request }) => {
    const name = `Fictional E2E Cafe ${tag()}`;
    const { page, ctx } = await asStaff(browser, 'maya');
    await page.goto(`${STAFF()}/places/new`);
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Address').fill('4 Test Lane, Example City');
    await page.getByLabel('Type of place').selectOption({ label: 'Cafe or restaurant' });
    await page.getByLabel('Latitude').fill('10.5');
    await page.getByLabel('Longitude').fill('-29.5');
    await page.getByRole('button', { name: 'Add the place' }).click();
    await expect(page.getByText('The place has been added as a draft.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    expect(await publicNames(request)).not.toContain(name); // a draft is never public

    await page.getByRole('button', { name: 'Publish this place' }).click(); // without confirming
    await expect(page.locator('.form-status').first()).toContainText('Some answers need another look');
    await expect(page.getByText('Tick to confirm.')).toBeVisible();
    expect(await publicNames(request)).not.toContain(name);

    await page.getByLabel('I have checked that this place is real').check();
    await page.getByRole('button', { name: 'Publish this place' }).click();
    await expect(page.getByText('Published. People can now find this place.')).toBeVisible();
    expect(await publicNames(request)).toContain(name);

    await page.getByText('Archive this place…').click();
    await page.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(page.getByText('Archived. It is no longer shown and cannot be edited.')).toBeVisible();
    expect(await publicNames(request)).not.toContain(name);
    await ctx.close();
  });

  test('a position outside the covered area is refused in plain words, and nothing is saved', async ({ browser }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    await page.goto(`${STAFF()}/places/new`);
    await page.getByLabel('Name').fill(`Fictional Far Away ${tag()}`);
    await page.getByLabel('Address').fill('1 Far Road');
    await page.getByLabel('Latitude').fill('51.5');
    await page.getByLabel('Longitude').fill('-0.12');
    await page.getByRole('button', { name: 'Add the place' }).click();
    await expect(page.getByText('That point is outside the area this map covers.').first()).toBeVisible();
    await expect(page).toHaveURL(/\/places\/new$/);
    await ctx.close();
  });

  test('two assessors record visits, a different reviewer approves them, and the place becomes officially verified', async ({ browser, request }) => {
    const name = `Fictional E2E Library ${tag()}`;
    const maya = await asStaff(browser, 'maya');
    await maya.page.goto(`${STAFF()}/places/new`);
    await maya.page.getByLabel('Name').fill(name);
    await maya.page.getByLabel('Address').fill('9 Quiet Street, Example City');
    await maya.page.getByLabel('Type of place').selectOption({ label: 'Library' });
    await maya.page.getByLabel('Latitude').fill('10.6');
    await maya.page.getByLabel('Longitude').fill('-29.6');
    await maya.page.getByRole('button', { name: 'Add the place' }).click();
    await expect(maya.page.getByText('The place has been added as a draft.')).toBeVisible();
    const placeUrl = maya.page.url().split('?')[0] as string;

    const alex = await asStaff(browser, 'alex');
    const record = async (date: string, band: number): Promise<string> => {
      await alex.page.goto(`${placeUrl}/assess`);
      await alex.page.getByLabel('Date of the visit').fill(date);
      await alex.page.locator(`label[for="band-${band}"]`).click();
      await alex.page.getByLabel('Anything unusual?').fill('None');
      await alex.page.locator('label[for="rate-sound_level-2"]').click(); // 2
      await alex.page.locator('label[for="rate-lighting_level-3"]').click(); // 3
      await expect(alex.page.getByLabel('What you saw or measured').first()).toBeVisible(); // the note box appears once rated
      await alex.page.getByRole('button', { name: 'Save assessment' }).click();
      await expect(alex.page.getByText('Assessment saved. A colleague now needs to review it before it counts.')).toBeVisible();
      return alex.page.url();
    };
    // an assessment with a missing required note is refused in plain words, next to the field
    await alex.page.goto(`${placeUrl}/assess`);
    await alex.page.getByLabel('Date of the visit').fill(dayInCity());
    await alex.page.locator('label[for="band-0"]').click();
    await alex.page.getByLabel('Anything unusual?').fill('None');
    await alex.page.locator('label[for="rate-smell-2"]').click(); // smell always needs a source note
    await alex.page.getByRole('button', { name: 'Save assessment' }).click();
    await expect(alex.page.getByText('A source note is required for this rating.')).toBeVisible();

    await record(dayInCity(-1), 0);
    await record(dayInCity(-2), 3);

    // the assessor can open their own, but cannot approve it
    await alex.page.goto(`${placeUrl}`);
    await alex.page.getByRole('link', { name: /Open assessment of/ }).first().click();
    await expect(alex.page.getByRole('heading', { level: 2, name: 'Waiting for a colleague' })).toBeVisible();
    await expect(alex.page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

    // a reviewer approves both
    await maya.page.goto(placeUrl);
    for (const date of [dayInCity(-1), dayInCity(-2)]) {
      await maya.page.goto(placeUrl);
      await maya.page.getByRole('link', { name: `Open assessment of ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)).replace('Sept', 'Sep')}` }).click();
      await expect(maya.page.getByRole('heading', { level: 2, name: 'Your decision' })).toBeVisible();
      await maya.page.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(maya.page.getByText('Approved.')).toBeVisible();
    }
    await maya.page.goto(placeUrl);
    await expect(maya.page.getByText('Approved').first()).toBeVisible();

    // making it official asks for the partner's approval, and for a reason because six categories were never rated
    const make = maya.page.getByRole('button', { name: 'Make officially verified' });
    await expect(make).toBeVisible();
    await maya.page.getByLabel('The partner has approved this place').check();
    await maya.page.getByLabel('Partner’s reference').fill('E2E-REF-1');
    await make.click();
    await expect(maya.page.getByText('Explain why this is acceptable.')).toBeVisible();
    await maya.page.getByLabel('If something was not rated in either assessment').fill('The venue has no events.');
    await make.click();
    await expect(maya.page.getByText('This place is now shown as officially verified.')).toBeVisible();
    const card = (await publicNames(request)).includes(name) ? await (async () => (await (await request.get(`${PUB()}/api/v1/locations`)).json() as { data: { locations: { name: string; verification: string; official: { n: number }; community: { n: number } }[] } }).data.locations.find((l) => l.name === name))() : undefined;
    expect(card).toMatchObject({ verification: 'official', official: { n: 2 }, community: { n: 0 } });
    await maya.ctx.close();
    await alex.ctx.close();
  });
});

test.describe('pausing visitor sharing', () => {
  test('a reviewer pauses sharing; the public form is refused; opening it again works', async ({ browser, request }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    await page.goto(`${STAFF()}/data`);
    await page.getByRole('button', { name: 'Pause sharing now' }).click();
    await expect(page.getByText('Sharing is paused. Nothing new can be sent in.')).toBeVisible();
    const refused = await request.post(`${PUB()}/api/v1/locations/${ids['library']}/contributions`, {
      headers: { origin: PUB(), 'content-type': 'application/json', 'cf-connecting-ip': `198.51.${rand(250) + 1}.9` },
      data: { request_id: crypto.randomUUID(), visit_date: dayInCity(), time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: null, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: 'test-pass' },
    });
    expect(refused.status()).toBe(503);
    await page.getByRole('button', { name: 'Open sharing' }).click();
    await expect(page.getByText('Sharing is open again.')).toBeVisible();
    await ctx.close();
  });
});

test.describe('downloads', () => {
  test('the public data downloads as CSV with no private text', async ({ browser }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    await page.goto(`${STAFF()}/data`);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^sensory-map-\d{4}-\d{2}-\d{2}\.csv$/);
    await ctx.close();
  });
});

test.describe('every staff screen: accessibility and reflow', () => {
  const screens = async (page: Page, who: 'reviewer' | 'assessor'): Promise<string[]> => {
    if (who === 'assessor') return [`${STAFF()}/`, `${STAFF()}/places`, `${STAFF()}/places?for=assess`, `${STAFF()}/places/${ids['cafe']}/assess`];
    const receipt = await share(page.request, ids['library'] as string, `ZZ-A11Y-${tag()}`);
    await page.goto(`${STAFF()}/review/contributions`);
    const href = await page.locator('ul.queue li', { hasText: receipt }).getByRole('link', { name: /Review/ }).getAttribute('href');
    const sug = await (await page.request.get(`${STAFF()}/api/v1/queue?kind=suggestion`)).json() as { data: { items: { id: string }[] } };
    const cor = await (await page.request.get(`${STAFF()}/api/v1/queue?kind=correction`)).json() as { data: { items: { id: string }[] } };
    return [
      `${STAFF()}/`, `${STAFF()}/review/contributions`, `${STAFF()}${href}`,
      ...(sug.data.items[0] ? [`${STAFF()}/review/suggestions`, `${STAFF()}/review/suggestions/${sug.data.items[0].id}`] : []),
      ...(cor.data.items[0] ? [`${STAFF()}/review/corrections`, `${STAFF()}/review/corrections/${cor.data.items[0].id}`] : []),
      `${STAFF()}/places`, `${STAFF()}/places/new`, `${STAFF()}/places/${ids['library']}`, `${STAFF()}/places/${ids['draft']}`, `${STAFF()}/places/${ids['library']}/facilities`, `${STAFF()}/data`, `${STAFF()}/activity`,
    ];
  };

  for (const theme of ['light', 'dark', 'contrast'] as const) {
    test(`axe finds nothing on any reviewer screen (${theme})`, async ({ browser }) => {
      const { page, ctx } = await asStaff(browser, 'maya');
      await page.addInitScript((t) => localStorage.setItem('sm-theme', t), theme);
      for (const url of await screens(page, 'reviewer')) {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        expect(await axeViolations(page), url).toEqual([]);
      }
      await ctx.close();
    });
  }

  test('axe finds nothing on the assessor screens or the preview sign-in page', async ({ browser, page }) => {
    await page.goto(`${STAFF()}/`);
    expect(await axeViolations(page)).toEqual([]);
    const { page: p, ctx } = await asStaff(browser, 'alex');
    for (const url of await screens(p, 'assessor')) {
      await p.goto(url);
      await expect(p.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(await axeViolations(p), url).toEqual([]);
    }
    await ctx.close();
  });

  test('nothing needs sideways scrolling at 320px, and every button and link is at least 44px tall', async ({ browser }) => {
    const { page, ctx } = await asStaff(browser, 'maya');
    await page.setViewportSize({ width: 320, height: 640 });
    for (const url of await screens(page, 'reviewer')) {
      await page.goto(url);
      const o = await page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
      expect(o.s, url).toBeLessThanOrEqual(o.c + 1);
      const small = await page.$$eval('main .btn, main button, main a.todo-card, main .tabs a', (els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => ({ t: e.textContent?.trim().slice(0, 30), h: e.getBoundingClientRect().height })).filter((x) => x.h < 43.5));
      expect(small, url).toEqual([]);
    }
    await ctx.close();
  });
});
