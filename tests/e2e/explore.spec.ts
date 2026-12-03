// The Explore experience (owner decisions 1 Dec 2026): opens straight into the useful product (search, Map and List,
// collapsed Preferences, a real interactive map, concise cards); the list is independently selectable and complete; the
// map is optional and its failure never blocks the list. Expected result sets come from the shared, unit-tested filter
// engine applied to the SAME read model the page fetched, so these tests prove the interface applies exactly those rules.
import type { Page } from '@playwright/test';
import { applyFilters, EMPTY_FILTER } from '../../packages/shared/src/filtering.ts';
import type { FilterState } from '../../packages/shared/src/filtering.ts';
import { hydrate, validateListPayload } from '../../packages/shared/src/list-model.ts';
import { ratingsFor } from '../../packages/shared/src/preferences.ts';
import { expect, ids, openExplore, tabKey, test } from './support.ts';

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name or type of place' });
const count = (page: Page) => page.locator('#result-count');
const prefsButton = (page: Page) => page.getByRole('button', { name: /^Preferences/ });
const chip = (page: Page, group: string, label: string) => page.getByRole('group', { name: group, exact: true }).getByLabel(label, { exact: true });
const visibleNames = async (page: Page) => (await page.locator('#results > li:not([hidden]) h2').allTextContents()).map((n) => n.replace('Fictional ', ''));
const openPrefs = async (page: Page) => {
  if ((await prefsButton(page).getAttribute('aria-expanded')) !== 'true') await prefsButton(page).click();
};
const openMore = async (page: Page) => {
  await openPrefs(page);
  if ((await page.locator('#more-prefs').getAttribute('open')) === null) await page.locator('#more-prefs > summary').click();
};

/** What the shared engine says the page should show for these choices, from the read model the page itself fetched. */
async function engine(page: Page, state: Partial<FilterState>) {
  const body = await (await page.request.get('/api/v1/locations')).json();
  const v = validateListPayload(body);
  if (!v.ok) throw new Error(v.reason);
  const r = applyFilters(v.cards.map(hydrate), { ...EMPTY_FILTER, ...state });
  return { names: r.matches.map((c) => c.name.replace('Fictional ', '')), insufficient: r.insufficient.length };
}
const sound = (...buckets: string[]): Partial<FilterState> => ({ ratings: { sound_level: ratingsFor(buckets) } });

test.describe('the home screen opens straight into the product', () => {
  test.beforeEach(async ({ page }) => {
    await openExplore(page);
  });

  test('a short heading, a prominent search, Map and List, Preferences collapsed, the map, and concise cards', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Explore the city, your way');
    await expect(search(page)).toBeVisible();
    await expect(page.locator('#view-switch')).toBeVisible();
    await expect(page.locator('#view-map')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#map-pane')).toBeVisible();
    await expect(page.locator('#map .leaflet-container, #map.leaflet-container')).toBeVisible();
    await expect(prefsButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#prefs')).toBeHidden();
    await expect(page.locator('#prefs-count')).toBeHidden();
    await expect(page.locator('#clear-filters')).toBeHidden();
    await expect(count(page)).toHaveText('10 places');
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
  });

  test('every card: name, type, Sound / Light / Crowds in that order, one evidence line, one clear action, no numbers', async ({ page }) => {
    const hall = page.locator(`#results > li[data-id="${ids['hall']}"]`);
    await expect(hall.locator('h2 a')).toHaveText('Fictional Market Hall');
    await expect(hall.locator('.kind')).toHaveText('Shopping');
    expect(await hall.locator('[data-line]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['line']))).toEqual(['sound_level', 'lighting_level', 'crowd_level']);
    expect(await hall.locator('[data-line] .t').allTextContents()).toEqual(['Recorded as loud', 'Recorded as bright', 'Recorded as busy']);
    await expect(hall.locator('[data-role="note"] .t')).toHaveText('Unpredictable sounds recorded'); // from recorded evidence, one note only
    await expect(hall.locator('[data-role="basis"]')).toHaveText('Based on 2 visits by our team');
    await expect(hall.locator('.go')).toContainText('See what to expect');
    await expect(hall.locator('.closed')).toHaveText('Temporarily closed');
    expect(await hall.innerText()).not.toMatch(/\bof 5\b|\d\.\d/);
  });

  test('unknown is never shown as absence or good news, and a quiet space only where it is known', async ({ page }) => {
    const none = page.locator(`#results > li[data-id="${ids['leisure']}"]`);
    expect(await none.locator('[data-line] .t').allTextContents()).toEqual(['No sound information yet', 'No light information yet', 'No crowd information yet']);
    await expect(none.locator('[data-line].unknown')).toHaveCount(3);
    for (const line of await none.locator('[data-line]').all()) await expect(line).toBeHidden(); // folded away: the one basis line says it
    await expect(none.locator('[data-role="basis"]')).toHaveText('Not yet assessed');
    await expect(none.locator('[data-role="refuge"]')).toHaveCount(0);
    await expect(none.locator('[data-role="note"]')).toBeHidden();
    await expect(page.locator(`#results > li[data-id="${ids['library']}"] [data-role="refuge"]`)).toContainText('Quiet space available');
  });

  test('the map has a pin for every place, each a labelled keyboard target, and visible attribution', async ({ page }) => {
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(10);
    const labels = await page.locator('#map .leaflet-marker-icon').evaluateAll((els) => els.map((e) => ({ role: e.getAttribute('role'), label: e.getAttribute('aria-label'), tab: e.getAttribute('tabindex') })));
    for (const l of labels) {
      expect(l.role).toBe('button');
      expect(l.tab).toBe('0');
      expect(l.label ?? '').toMatch(/, .+\. Show this place in the list$/);
    }
    await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
    await expect(page.locator('.leaflet-control-attribution')).toContainText('Placeholder map');
    await expect(page.getByRole('link', { name: 'Skip the map and go to the list' })).toBeVisible();
  });

  test('choosing a pin with the keyboard selects that place in the list', async ({ page, browserName }) => {
    const pin = page.getByRole('button', { name: /^Fictional Riverside Library, Library\./ });
    await pin.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(`#results > li[data-id="${ids['library']}"]`)).toHaveClass(/selected/);
    await expect(page.locator(`#results > li[data-id="${ids['library']}"] h2 a`)).toHaveAttribute('aria-current', 'true');
    await pin.focus();
    await page.keyboard.press(' ');
    await expect(page.locator(`#results > li[data-id="${ids['library']}"]`)).toHaveClass(/selected/);
    void browserName;
  });

  test('Map and List are independently selectable; the list alone is complete', async ({ page }) => {
    await page.locator('#view-list').click();
    await expect(page.locator('#view-list')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#map-pane')).toBeHidden();
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
    await page.locator('#view-map').click();
    await expect(page.locator('#map-pane')).toBeVisible();
    await expect(page.locator('#view-map')).toHaveAttribute('aria-pressed', 'true');
  });

  test('filtering moves the pins with the list', async ({ page }) => {
    await openPrefs(page);
    await chip(page, 'Sound', 'Quiet').check();
    const want = await engine(page, sound('low'));
    await expect.poll(() => visibleNames(page)).toEqual(want.names);
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(want.names.length);
    // DS-13: the choices are kept when the view changes (list and map share one state, held only in memory)
    await page.locator('#view-list').click();
    await expect(page.locator('#prefs-count')).toHaveText('1');
    expect(await visibleNames(page)).toEqual(want.names);
    await page.locator('#view-map').click();
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(want.names.length);
    expect(await visibleNames(page)).toEqual(want.names);
  });
});

test.describe('the map is optional: its failure never blocks the list', () => {
  test('a map script that cannot load gives a message and a retry, switches to the list, and everything else works', async ({ page }) => {
    await page.route('**/assets/js/map.js', (route) => route.abort());
    await openExplore(page);
    await expect(page.locator('#map-status')).toBeVisible();
    await expect(page.locator('#map-status')).toContainText('The map could not load. The list shows every place.');
    await expect(page.locator('#view-list')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
    await search(page).fill('library');
    await expect(count(page)).toHaveText('1 place matches.');
    await page.unroute('**/assets/js/map.js');
    await page.locator('#map-status').getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(1); // the map comes back showing what the list shows (one match)
    await search(page).fill('');
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(10);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('real tiles are requested only with a key, failures are announced, and pins and list keep working', async ({ page }) => {
    const tileRequests: string[] = [];
    await page.route('**/', async (route) => {
      if (route.request().resourceType() !== 'document') return route.continue();
      const res = await route.fetch();
      const html = (await res.text()).replace('data-mode="mock" data-engine="leaflet" data-key=""', 'data-mode="maptiler" data-engine="leaflet" data-key="TEST-KEY-NOT-REAL"');
      const csp = (res.headers()['content-security-policy'] ?? '').replace("img-src 'self' data:", "img-src 'self' data: https://api.maptiler.com");
      await route.fulfill({ response: res, body: html, headers: { ...res.headers(), 'content-security-policy': csp } });
    });
    await page.route('https://api.maptiler.com/**', (route) => {
      if (route.request().url().includes('/maps/')) tileRequests.push(route.request().url()); // the MapTiler logo is requested too: not a tile
      return route.abort();
    });
    await openExplore(page);
    await expect(page.locator('#map-status')).toContainText('The map pictures could not load. The pins and the list still work.');
    expect(tileRequests.length).toBeGreaterThan(0);
    expect(tileRequests[0]).toMatch(/^https:\/\/api\.maptiler\.com\/maps\/streets-v4\/256\/\d+\/\d+\/\d+\.png\?key=TEST-KEY-NOT-REAL$/);
    await expect(page.locator('#map .leaflet-marker-icon')).toHaveCount(10);
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});

test.describe('search', () => {
  test.beforeEach(async ({ page }) => {
    await openExplore(page);
  });

  test('searches name, address and place type, ignoring case and accents', async ({ page }) => {
    for (const [q, plural] of [['CAFE', 2], ['  lumiere ', 1], ['library', 1]] as const) {
      await search(page).fill(q);
      await expect(count(page)).toHaveText(`${plural} ${plural === 1 ? 'place matches' : 'places match'}.`);
    }
    await search(page).fill('CAFE');
    await expect.poll(async () => (await visibleNames(page)).sort()).toEqual(['Café Lumière', 'Corner Cafe']);
    await search(page).fill('zzzz');
    await expect(count(page)).toHaveText('No places match.');
    await expect(page.locator('#no-match')).toBeVisible();
    await expect(page.locator('#no-match')).toContainText('clear your preferences');
  });

  test('typing never steals focus, sends nothing, and does not touch the URL or storage', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await search(page).pressSequentially('lib');
    await expect(count(page)).toHaveText('1 place matches.');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('q');
    expect(page.url()).toBe(`${new URL(page.url()).origin}/`);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    await openPrefs(page);
    await chip(page, 'Sound', 'Quiet').check();
    await expect(count(page)).toContainText('places match.');
    expect(requests.filter((u) => !/\/assets\/|leaflet/.test(u))).toEqual([]); // the query and every choice stay in the browser
  });
});

test.describe('preferences: collapsed, plain, equal for higher and lower', () => {
  test.beforeEach(async ({ page }) => {
    await openExplore(page);
  });

  test('opening shows plain choices; advanced ones stay behind "More preferences"', async ({ page }) => {
    await prefsButton(page).click();
    await expect(page.locator('#prefs')).toBeVisible();
    await expect(prefsButton(page)).toHaveAttribute('aria-expanded', 'true');
    for (const [group, labels] of [['Sound', ['Quiet', 'Moderate', 'Loud']], ['Light', ['Dim', 'Moderate brightness', 'Bright']], ['Crowds', ['Few people', 'Some people', 'Busy']]] as const) {
      expect(await page.getByRole('group', { name: group, exact: true }).locator('.chip span').allTextContents()).toEqual([...labels]);
    }
    await expect(chip(page, 'Quiet space', 'A quiet space is available')).toBeVisible();
    await expect(page.locator('#more-prefs')).not.toHaveAttribute('open', '');
    await expect(page.getByRole('group', { name: 'Time of day', exact: true })).toBeHidden();
    await page.locator('#more-prefs > summary').click();
    for (const g of ['Sound pattern', 'Light quality', 'Smell', 'Visual activity', 'Leaving', 'Time of day', 'Where the information comes from', 'Facilities confirmed as present', 'Type of place']) {
      await expect(page.getByRole('group', { name: g, exact: true }), g).toBeVisible();
    }
  });

  for (const [name, buckets] of [['quieter', ['low']], ['louder', ['high']], ['moderate', ['mid']], ['quieter OR louder (OR within a group)', ['low', 'high']]] as const) {
    test(`Sound: ${name} shows exactly what the shared filter rules say`, async ({ page }) => {
      await openPrefs(page);
      for (const b of buckets) await chip(page, 'Sound', b === 'low' ? 'Quiet' : b === 'mid' ? 'Moderate' : 'Loud').check();
      const want = await engine(page, sound(...buckets));
      await expect.poll(() => visibleNames(page)).toEqual(want.names);
      await expect(count(page)).toHaveText(want.names.length === 0 ? (want.insufficient > 0 ? /No places match\./ : 'No places match.') : new RegExp(`^${want.names.length} ${want.names.length === 1 ? 'place matches' : 'places match'}\\.`));
      await expect(page.locator('#prefs-count')).toHaveText('1');
      await expect(page.locator('#prefs-count')).toHaveAttribute('aria-label', '1 choice chosen');
      await expect(page.locator('#clear-filters')).toBeVisible();
    });
  }

  test('AND across groups, and the quiet-space choice reports places where it is not known as "too little information"', async ({ page }) => {
    await openPrefs(page);
    await chip(page, 'Sound', 'Quiet').check();
    await chip(page, 'Crowds', 'Few people').check();
    const state = { ratings: { sound_level: ratingsFor(['low']), crowd_level: ratingsFor(['low']) } };
    await expect.poll(() => visibleNames(page)).toEqual((await engine(page, state)).names);
    await expect(page.locator('#prefs-count')).toHaveText('2');
    await chip(page, 'Quiet space', 'A quiet space is available').check();
    const with3 = await engine(page, { ...state, refuge: true });
    await expect.poll(() => visibleNames(page)).toEqual(with3.names);
    await expect(page.locator('#prefs-count')).toHaveText('3');
    await page.getByRole('button', { name: 'Clear preferences' }).click();
    await chip(page, 'Quiet space', 'A quiet space is available').check();
    const refuge = await engine(page, { refuge: true });
    await expect.poll(() => visibleNames(page)).toEqual(refuge.names);
    expect(refuge.insufficient).toBeGreaterThan(0); // places whose quiet space is not confirmed
    await expect(page.locator('#insufficient')).toBeVisible();
    await expect(page.locator('#insufficient')).toContainText('does not mean they are unsuitable');
  });

  test('more preferences: time of day, where the information comes from, facilities and type of place', async ({ page }) => {
    await openMore(page);
    await chip(page, 'Time of day', 'Morning').check();
    await chip(page, 'Sound', 'Quiet').check();
    await expect.poll(() => visibleNames(page)).toEqual((await engine(page, { time: 'morning', ...sound('low') })).names);
    await chip(page, 'Where the information comes from', 'Visitor reports').check();
    await expect.poll(() => visibleNames(page)).toEqual((await engine(page, { time: 'morning', source: 'community', ...sound('low') })).names);
    await page.getByRole('button', { name: 'Clear preferences' }).click();
    await chip(page, 'Facilities confirmed as present', 'Step-free access').check();
    await expect.poll(() => visibleNames(page)).toEqual((await engine(page, { facilities: { step_free: ['present'] } })).names);
    await page.getByRole('button', { name: 'Clear preferences' }).click();
    await chip(page, 'Type of place', 'Library').check();
    await expect.poll(() => visibleNames(page)).toEqual(['Riverside Library']);
  });

  test('"Show places" closes the panel, says how many, and returns focus to Preferences', async ({ page }) => {
    await openPrefs(page);
    await chip(page, 'Sound', 'Quiet').check();
    const want = await engine(page, sound('low'));
    await expect(page.locator('#prefs-done')).toHaveText(`Show ${want.names.length} ${want.names.length === 1 ? 'place' : 'places'}`);
    await page.locator('#prefs-done').click();
    await expect(page.locator('#prefs')).toBeHidden();
    await expect(prefsButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(prefsButton(page)).toBeFocused();
    await expect(page.locator('#prefs-count')).toHaveText('1'); // the active choice stays indicated while collapsed
  });

  test('Clear resets every choice, the search and the count', async ({ page }) => {
    await openMore(page);
    await chip(page, 'Sound', 'Loud').check();
    await chip(page, 'Time of day', 'Evening').check();
    await search(page).fill('hall');
    await page.getByRole('button', { name: 'Clear preferences' }).click();
    await expect(count(page)).toHaveText('10 places');
    await expect(search(page)).toHaveValue('');
    expect(await page.locator('#finder input:checked').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).name + ':' + (e as HTMLInputElement).value))).toEqual(['time:', 'source:auto']);
    await expect(page.locator('#prefs-count')).toBeHidden();
    await expect(page.locator('#clear-filters')).toBeHidden();
    expect(await page.locator('#results > li:not([hidden])').count()).toBe(10);
  });

  test('chips work with the keyboard and show a visible focus ring and a tick (state is never colour alone)', async ({ page, browserName }) => {
    await openPrefs(page);
    const quiet = chip(page, 'Sound', 'Quiet');
    await quiet.focus();
    const ring = await quiet.evaluate((el) => getComputedStyle((el.nextElementSibling as HTMLElement)).outlineWidth);
    expect(parseFloat(ring)).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Space');
    await expect(quiet).toBeChecked();
    await expect(quiet.locator('xpath=following-sibling::span').locator('svg.tick')).toBeVisible();
    await expect(count(page)).toContainText('places match.');
    void tabKey(browserName);
  });
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('Preferences are collapsed, Map and List stay together with Preferences, and choosing a pin shows the place over the map', async ({ page }) => {
    await openExplore(page);
    await expect(prefsButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#prefs')).toBeHidden();
    const mid = await page.$$eval('#view-switch, #prefs-toggle', (els) => els.map((e) => e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2));
    expect(Math.abs((mid[0] as number) - (mid[1] as number))).toBeLessThan(2); // one row
    const right = await page.$eval('#prefs-toggle', (e) => e.getBoundingClientRect().right);
    expect(right).toBeLessThan(390 - 16 + 1); // with room to spare inside the page margin, so font metrics cannot wrap it
    await expect(page.locator('#results')).toBeHidden(); // map view on a phone shows the map, not both
    await page.getByRole('button', { name: /^Fictional Orchard Park, Park or garden\./ }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#peek')).toBeVisible();
    await expect(page.locator('#peek h2 a')).toHaveText('Fictional Orchard Park');
    await page.locator('#view-list').click();
    await expect(page.locator('#results')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('hostile data is inert text', () => {
  test('a place named with markup is shown as text in the list and the not-enough-information list', async ({ page }) => {
    await openExplore(page);
    await expect(page.locator('#results')).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('#results img').count()).toBe(0);
    await openPrefs(page);
    await chip(page, 'Sound', 'Quiet').check();
    await page.locator('#insufficient > summary').click();
    await expect(page.locator('#insufficient-list')).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('#insufficient-list img').count()).toBe(0);
  });
});

test.describe('coming back from a place page', () => {
  test('returns to the same chosen place, the same view and where the map was looking, with nothing stored', async ({ page }) => {
    await openExplore(page);
    const pin = page.locator('#map .leaflet-marker-icon').first();
    await pin.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#peek .place')).toHaveCount(1);
    const chosen = await page.locator('#peek .place').getAttribute('data-id');
    await page.locator('#peek h2 a').click();
    await expect(page.locator('h1')).not.toHaveText('Explore the city, your way');
    await page.goBack();
    await expect(page.locator('#peek .place')).toHaveCount(1);
    await expect(page.locator('#peek .place')).toHaveAttribute('data-id', chosen ?? '');
    await expect(page.locator(`#results li.selected[data-id="${chosen}"]`)).toHaveCount(1);
    const stored = await page.evaluate(() => ({ local: Object.keys(localStorage).filter((k) => k !== 'sm-theme'), session: Object.keys(sessionStorage), cookies: document.cookie }));
    expect(stored).toEqual({ local: [], session: [], cookies: '' }); // the view is remembered in this tab's history entry only
  });
});
