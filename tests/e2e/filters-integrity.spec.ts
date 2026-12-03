// Review findings SM-001, SM-002, SM-003 in a real browser, against the real Worker and fictional fixtures.
//  SM-001  a card shows the evidence (source, time of day) the filter evaluated, labelled as such, never the other source's
//  SM-002  the page may be older than the API: places published/archived/changed in between are reconciled, never invented
//  SM-003  a malformed payload or a failure part-way through applying a filter puts the complete server-rendered list back
import type { Page, Route } from '@playwright/test';
import { expect, ids, test } from './support.ts';

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name or type of place' });
const count = (page: Page) => page.locator('#result-count');
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const chip = (page: Page, g: string, label: string) => group(page, g).getByLabel(label, { exact: true });
const card = (page: Page, key: string) => page.locator(`#results > li[data-id="${ids[key]}"]`);
const visibleNames = async (page: Page) => (await page.locator('#results > li:not([hidden]) h2').allTextContents()).map((n) => n.replace('Fictional ', ''));
const allTexts = (page: Page) => page.locator('#results > li').evaluateAll((els) => els.map((e) => e.textContent ?? ''));
const allIds = (page: Page) => page.locator('#results > li').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['id'] ?? ''));
const openPrefs = async (page: Page) => {
  if ((await page.locator('#prefs-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('#prefs-toggle').click();
};
const openMore = async (page: Page) => {
  await openPrefs(page);
  if ((await page.locator('#more-prefs').getAttribute('open')) === null) await page.locator('#more-prefs > summary').click();
};
const useSource = async (page: Page, label: string) => {
  await openMore(page);
  await chip(page, 'Where the information comes from', label).check();
};
const line = (page: Page, key: string, id = 'sound_level') => card(page, key).locator(`[data-line="${id}"] .t`);

// A route handler that is still running when a test ends would be reported against an unrelated test; stop them cleanly.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

type Body = { data: { locations: Record<string, any>[] } };

/**
 * Serve the real API response, optionally altered: this is what the database would answer after something changed.
 * `drift.on = false` makes the API agree with the page again (the state after the data settles).
 */
async function serveLocations(page: Page, alter: (body: Body) => void): Promise<{ on: boolean }> {
  const drift = { on: true };
  await page.route('**/api/v1/locations', async (route: Route) => {
    const res = await route.fetch();
    const body = (await res.json()) as Body;
    if (drift.on) alter(body);
    await route.fulfill({ response: res, json: body });
  });
  return drift;
}

/** Open the page and wait until the API response has been received and handled by the enhancement. */
async function open(page: Page): Promise<void> {
  const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/locations') && r.request().method() === 'GET');
  await page.goto('/');
  await expect(page.locator('#results > li')).toHaveCount(10); // the server rendered every place (the count text may already have been updated)
  await (await answered).finished();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 80)));
}

/** The complete server-rendered state, captured before the visitor does anything. */
async function original(page: Page) {
  return { order: await allIds(page), texts: await allTexts(page), count: (await count(page).textContent()) ?? '' };
}

async function expectOriginalListRestored(page: Page, before: Awaited<ReturnType<typeof original>>, message: RegExp) {
  await expect(page.locator('#filter-error')).toBeVisible();
  await expect(page.locator('#filter-error')).toHaveText(message);
  expect(await allIds(page)).toEqual(before.order); // original order
  expect(await allTexts(page)).toEqual(before.texts); // original text of every card (nothing re-described)
  expect(await page.locator('#results > li:not([hidden])').count()).toBe(before.order.length); // every card visible
  await expect(count(page)).toHaveText(before.count); // original count
  await expect(page.locator('#no-match')).toBeHidden();
  await expect(page.locator('#insufficient')).toBeHidden();
  await expect(page.locator('#stale-notice')).toBeHidden();
  expect(await page.locator('#results > li[data-filtered="true"]').count()).toBe(0);
  expect(await page.locator('#finder input:not([disabled]), #finder select:not([disabled])').count()).toBe(0); // filtering is off
}

test.describe('SM-001: the card shows the evidence the filter used', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('a verified place with conflicting community evidence: ours by default, visitors on request, never mixed', async ({ page }) => {
    const hall = card(page, 'hall');
    await expect(hall).toHaveAttribute('data-source', 'official');
    await expect(hall).toHaveAttribute('data-filtered', 'false');
    await expect(hall.locator('[data-role="basis"]')).toHaveText('Based on 2 visits by our team');
    await expect(line(page, 'hall')).toHaveText('Recorded as loud');

    await useSource(page, 'Visitor reports');
    await expect(hall).toHaveAttribute('data-source', 'community');
    await expect(hall).toHaveAttribute('data-filtered', 'true');
    await expect(hall.locator('[data-role="basis"]')).toHaveText('Showing visitor reports (2)');
    await expect(line(page, 'hall')).toHaveText('Reported as quiet');
    await expect(hall.locator('[data-role="basis"]')).not.toContainText(/team/i);
  });

  test('a match is displayed with the words it was matched on (quiet visitor reports, not the loud team record)', async ({ page }) => {
    await useSource(page, 'Visitor reports');
    await chip(page, 'Sound', 'Quiet').check();
    await expect.poll(() => visibleNames(page)).toContain('Market Hall');
    await expect(line(page, 'hall')).toHaveText('Reported as quiet');
    await expect(card(page, 'hall')).toHaveAttribute('data-source', 'community');
    // Back to automatic: the same quiet choice no longer matches the team's (loud) record, so the place is not shown.
    await chip(page, 'Where the information comes from', 'Automatic').check();
    await expect.poll(() => visibleNames(page)).not.toContain('Market Hall');
  });

  test('a time of day is shown as such, per source', async ({ page }) => {
    const hall = card(page, 'hall');
    await openMore(page);
    await chip(page, 'Time of day', 'Morning').check();
    await chip(page, 'Sound', 'Loud').check();
    await expect.poll(() => visibleNames(page)).toContain('Market Hall');
    await expect(hall).toHaveAttribute('data-band', 'morning');
    await expect(hall).toHaveAttribute('data-source', 'official');
    await expect(hall.locator('[data-role="basis"]')).toHaveText("Showing our team's visits (1), morning only");
    await expect(line(page, 'hall')).toHaveText('Recorded as loud');

    await chip(page, 'Where the information comes from', 'Visitor reports').check();
    await expect.poll(() => visibleNames(page)).not.toContain('Market Hall'); // visitors' mornings were quiet, not loud
    await chip(page, 'Sound', 'Loud').uncheck();
    await chip(page, 'Sound', 'Quiet').check();
    await expect.poll(() => visibleNames(page)).toContain('Market Hall');
    await expect(hall).toHaveAttribute('data-source', 'community');
    await expect(hall.locator('[data-role="basis"]')).toHaveText('Showing visitor reports (1), morning only');
    await expect(line(page, 'hall')).toHaveText('Reported as quiet');
  });

  test('clearing puts back exactly the text the server rendered, for every card', async ({ page }) => {
    const before = await original(page);
    await useSource(page, 'Visitor reports');
    await chip(page, 'Sound', 'Quiet').check();
    await expect.poll(async () => (await allTexts(page)).join()).not.toBe(before.texts.join());
    await page.getByRole('button', { name: 'Clear preferences' }).click();
    await expect(count(page)).toHaveText(before.count);
    expect(await allTexts(page)).toEqual(before.texts);
    expect(await page.locator('#results > li[data-filtered="true"]').count()).toBe(0);
  });
});

test.describe('SM-002: the page can be older than the API', () => {
  test('in sync: no notice, nothing hidden', async ({ page }) => {
    await open(page);
    await search(page).fill('cafe');
    await expect(count(page)).toHaveText('2 places match.');
    await expect(page.locator('#stale-notice')).toBeHidden();
  });

  test('ARCHIVED after the page was rendered: the place is hidden, counted out, and the visitor is told', async ({ page }) => {
    await serveLocations(page, (b) => {
      b.data.locations = b.data.locations.filter((c) => c['id'] !== ids['park']);
    });
    await open(page);
    await expect(page.locator('#stale-notice')).toBeVisible();
    await expect(page.locator('#stale-notice')).toContainText('1 place is no longer listed and has been hidden');
    await expect(card(page, 'park')).toBeHidden();
    await expect(count(page)).toHaveText('9 places'); // the count describes the cards the visitor can see
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(9);
    await search(page).fill('orchard');
    await expect(count(page)).toHaveText('No places match.');
    await expect(page.locator('#no-match')).toBeVisible();
  });

  test('PUBLISHED after the page was rendered: no phantom match without a card; the visitor is told to refresh', async ({ page }) => {
    await serveLocations(page, (b) => {
      const clone = JSON.parse(JSON.stringify(b.data.locations.find((c) => c['id'] === ids['library']))) as Record<string, any>;
      clone['id'] = '99999999-9999-4999-8999-999999999999';
      clone['name'] = 'Fictional Newly Published Place';
      b.data.locations.push(clone);
    });
    await open(page);
    await expect(page.locator('#stale-notice')).toContainText('1 new place has been added');
    await expect(page.locator('#stale-notice').getByRole('button', { name: 'Refresh the list' })).toBeVisible();
    await expect(count(page)).toHaveText('10 places');
    await search(page).fill('newly published');
    await expect(count(page)).toHaveText('No places match.'); // not "1 place matches." with nothing to see
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(0);
    await expect(page.locator('#insufficient')).toBeHidden();
    await search(page).fill('');
    await expect(count(page)).toHaveText('10 places');
  });

  test('NEW EVIDENCE approved after the render: the change is reported and the fresh data is what is evaluated and shown', async ({ page }) => {
    await serveLocations(page, (b) => {
      const c = b.data.locations.find((x) => x['id'] === ids['cafe'])!;
      c['last_observed'] = '2026-11-29';
    });
    await open(page);
    await expect(page.locator('#stale-notice')).toContainText('1 place has new information');
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
  });

  test('"Refresh the list" reloads the page', async ({ page }) => {
    const drift = await serveLocations(page, (b) => {
      b.data.locations.pop();
    });
    await open(page);
    const button = page.locator('#stale-notice').getByRole('button', { name: 'Refresh the list' });
    drift.on = false; // from now on the API and the page agree again
    const answeredAgain = page.waitForResponse((r) => r.url().endsWith('/api/v1/locations'));
    await Promise.all([page.waitForEvent('load'), button.click()]);
    await (await answeredAgain).finished();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 80)));
    await expect(count(page)).toHaveText('10 places');
    await expect(page.locator('#stale-notice')).toBeHidden();
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
  });
});

test.describe('SM-003: failure recovery restores the complete server-rendered list', () => {
  const lib = (b: Body) => b.data.locations.find((l) => l['id'] === ids['library']) as Record<string, any>;
  const malformed: [string, (b: Body) => void][] = [
    ['official masks missing on a place', (b) => delete lib(b)['official'].m],
    ['masks too short', (b) => (lib(b)['official'].m = [1, 2])],
    ['a mask that disagrees with the unknown count', (b) => (lib(b)['official'].m[0] = 0)],
    ['a band count above the total', (b) => (lib(b)['official'].b[1][0] = 99)],
    ['facilities malformed', (b) => (lib(b)['facilities'] = 'pau')],
    ['community evidence missing', (b) => delete lib(b)['community']],
    ['a location is null', (b) => (b.data.locations[1] = null as never)],
    ['locations is not a list', (b) => ((b.data as Record<string, unknown>)['locations'] = {})],
    ['an unknown place type', (b) => (b.data.locations[0]!['category'] = 'casino')],
  ];
  for (const [name, alter] of malformed) {
    test(`malformed nested payload (${name}) is rejected before anything is touched`, async ({ page }) => {
      await serveLocations(page, alter);
      const before = await (async () => {
        await page.goto('/');
        await expect(count(page)).toHaveText('10 places');
        return original(page);
      })();
      await expectOriginalListRestored(page, before, /Filtering is unavailable right now\. The full list of places is still shown below\./);
    });
  }

  test('a response that is not JSON, and one that is a server error, leave the full list in place', async ({ page }) => {
    await page.route('**/api/v1/locations', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '<html>proxy error</html>' }));
    await page.goto('/');
    await expect(count(page)).toHaveText('10 places');
    const before = await original(page);
    await expectOriginalListRestored(page, before, /Filtering is unavailable/);
    const second = await page.context().newPage();
    await second.route('**/api/v1/locations', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{}}' }));
    await second.goto('/');
    await expect(second.locator('#filter-error')).toBeVisible();
    expect(await second.locator('#results > li:not([hidden])').count()).toBe(10);
    await second.close();
  });

  /** Make the next call fail once, from inside the page, at the point the enhancement touches the DOM. */
  const failOnce = {
    reorderingTheList: `(() => { const o = Element.prototype.append; Element.prototype.append = function (...a) { if (window.__fail === 'append' && this.id === 'results') { window.__fail = ''; throw new Error('injected'); } return o.apply(this, a); }; })()`,
    writingTheCount: `(() => { const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); Object.defineProperty(Node.prototype, 'textContent', { ...d, set(v) { if (window.__fail === 'count' && this.id === 'result-count') { window.__fail = ''; throw new Error('injected'); } d.set.call(this, v); } }); })()`,
    writingTheNoMatchList: `(() => { const o = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function (...a) { if (window.__fail === 'insufficient' && this.id === 'insufficient-list') { window.__fail = ''; throw new Error('injected'); } return o.apply(this, a); }; })()`,
    insideTheFilterLogic: `(() => { const d = Object.getOwnPropertyDescriptor(Intl.Collator.prototype, 'compare'); Object.defineProperty(Intl.Collator.prototype, 'compare', { ...d, get() { if (window.__fail === 'logic') { window.__fail = ''; throw new Error('injected'); } return d.get.call(this); } }); })()`,
  } as const;

  for (const [name, script] of Object.entries(failOnce)) {
    const arm = name === 'reorderingTheList' ? 'append' : name === 'writingTheCount' ? 'count' : name === 'writingTheNoMatchList' ? 'insufficient' : 'logic';
    test(`a failure part-way through applying a filter (${name}) restores order, text, count and visibility`, async ({ page }) => {
      await page.addInitScript(script);
      await open(page);
      const before = await original(page);

      // Establish a real, visibly filtered and re-described state first (visitor reports, a sensory choice).
      await useSource(page, 'Visitor reports');
      await chip(page, 'Sound', 'Quiet').check();
      await expect(count(page)).toContainText('places match.');
      await expect.poll(() => allIds(page)).not.toEqual(before.order); // the list is reordered a frame after the count changes
      await expect.poll(async () => (await allTexts(page)).join()).not.toBe(before.texts.join());

      // Now arm one failure and make one more change.
      await page.evaluate((a) => ((window as unknown as { __fail: string }).__fail = a), arm);
      await search(page).fill('e');
      await expectOriginalListRestored(page, before, /Filtering stopped working, so the full list of places is shown again below\./);
      // The page is usable and honest afterwards: the profile links still work and nothing was lost.
      await expect(page.locator(`#results > li[data-id="${ids['library']}"] a`).first()).toHaveAttribute('href', `/locations/${ids['library']}`);
    });
  }

  test('a failure after the evidence source changed puts back the range wording of every line, not only the main wording', async ({ page }) => {
    await page.addInitScript(failOnce.writingTheCount);
    await open(page);
    const ranges = () => card(page, 'library').locator('[data-line] .range').allTextContents();
    const before = await original(page);
    const rangesBefore = await ranges();
    expect(rangesBefore.some((r) => r !== '')).toBe(true); // the card shows a plain-language range to start with

    // Choosing visitor reports re-describes the card, and the range wording changes with it.
    await useSource(page, 'Visitor reports');
    await expect.poll(ranges).not.toEqual(rangesBefore);

    await page.evaluate(() => ((window as unknown as { __fail: string }).__fail = 'count'));
    await search(page).fill('e');
    await expectOriginalListRestored(page, before, /Filtering stopped working, so the full list of places is shown again below\./);
    expect(await ranges()).toEqual(rangesBefore);
  });

  test('without JavaScript the same full list is served (the baseline every recovery returns to)', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
    const page = await context.newPage();
    await page.goto('/');
    expect(await page.locator('#results > li').count()).toBe(10);
    expect(await page.locator('#results > li[hidden]').count()).toBe(0);
    await context.close();
  });
});
