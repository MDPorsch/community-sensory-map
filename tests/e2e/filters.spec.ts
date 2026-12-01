// Search and filters (DS-11, DS-13, PR-32..34, T-U01 filter part). Expected sets are the unit-tested results of the
// shared filter rules on the fictional fixtures; these tests prove the UI applies exactly those rules, in a real
// browser, without query parameters or storage, and degrades to the full server-rendered list.
import type { Page } from '@playwright/test';
import { axeViolations, expect, tabKey, test } from './support.ts';

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name, area or place type' });
const count = (page: Page) => page.locator('#result-count');
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const visibleNames = async (page: Page) => (await page.locator('#results li.card:not([hidden]) h2').allInnerTexts()).map((n) => n.replace('Fictional ', ''));
const openMore = async (page: Page) => {
  if ((await page.locator('.more-filters').getAttribute('open')) === null) await page.locator('.more-filters summary').click();
};
const pick = (page: Page, legend: string, label: string) => group(page, legend).getByLabel(label, { exact: true }).check();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(count(page)).toHaveText('10 places');
  await page.waitForFunction(() => document.querySelectorAll('#filters input').length > 0);
});

test.describe('search and sort', () => {
  test('starts with every place and the filter form visible', async ({ page }) => {
    await expect(page.locator('#filters')).toBeVisible();
    expect(await page.locator('#results li.card:not([hidden])').count()).toBe(10);
    await expect(page.locator('#no-match')).toBeHidden();
    await expect(page.locator('#insufficient')).toBeHidden();
  });
  test('searches name, address and place type, ignoring case and accents', async ({ page }) => {
    await search(page).fill('CAFE');
    await expect(count(page)).toHaveText('2 places match.');
    expect((await visibleNames(page)).sort()).toEqual(['Café Lumière', 'Corner Cafe']);
    await search(page).fill('  lumiere ');
    await expect(count(page)).toHaveText('1 place matches.');
    await search(page).fill('library');
    await expect(count(page)).toHaveText('1 place matches.');
    await search(page).fill('zzzz');
    await expect(count(page)).toHaveText('No places match.');
    await expect(page.locator('#no-match')).toBeVisible();
  });
  test('sorts A to Z by default and Z to A on request, reordering the same cards', async ({ page }) => {
    const az = await visibleNames(page);
    await page.selectOption('#sort', 'za');
    await expect.poll(async () => (await visibleNames(page))[0]).toBe(az[az.length - 1]);
    expect(await visibleNames(page)).toEqual([...az].reverse());
    await page.selectOption('#sort', 'az');
    await expect.poll(() => visibleNames(page)).toEqual(az);
  });
  test('typing never steals focus, sends nothing, and does not touch the URL or storage', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await search(page).pressSequentially('lib');
    await expect(count(page)).toHaveText('1 place matches.');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('q');
    expect(page.url()).toBe(`${new URL(page.url()).origin}/`);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    await pick(page, 'Sound level', '2: Quiet');
    await page.selectOption('#sort', 'za');
    await expect(count(page)).toContainText('places match.');
    expect(requests).toEqual([]); // the query and every choice stay in the browser: no request of any kind was made
  });
});

test.describe('sensory filters (conservative, one evidence set at a time)', () => {
  test('OR within a dimension: sound "Quiet" matches only places whose evidence is all 2s', async ({ page }) => {
    await pick(page, 'Sound level', '2: Quiet');
    await expect(count(page)).toHaveText('3 places match. 2 places have too little information to compare.');
    expect((await visibleNames(page)).sort()).toEqual(['Café Lumière', 'Community Hub', 'Orchard Park']);
  });
  test('shows places that cannot be compared separately, never as "unsuitable", with hostile text inert', async ({ page }) => {
    await pick(page, 'Sound level', '2: Quiet');
    const box = page.locator('#insufficient');
    await expect(box).toBeVisible();
    await expect(page.locator('#insufficient-summary')).toHaveText('2 places have too little information for these choices');
    await box.locator('summary').click();
    await expect(page.locator('#insufficient-list')).toContainText('Fictional Leisure Centre');
    await expect(page.locator('#insufficient-list')).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('#insufficient-list img').count()).toBe(0);
    await expect(box).toContainText('does not mean they are unsuitable');
  });
  test('AND across dimensions', async ({ page }) => {
    await pick(page, 'Sound level', '2: Quiet');
    await pick(page, 'Crowd level', '1: Nearly empty');
    await expect.poll(async () => (await visibleNames(page)).sort()).toEqual(['Café Lumière', 'Orchard Park']);
  });
  test('a place with conflicting visits matches only when both extremes are allowed', async ({ page }) => {
    await pick(page, 'Sound level', '2: Quiet');
    await expect.poll(async () => await visibleNames(page)).not.toContain('Harbour Museum');
    await pick(page, 'Sound level', '5: Very loud');
    await expect.poll(async () => await visibleNames(page)).toContain('Harbour Museum');
  });
  test('time of day uses only visits in that band', async ({ page }) => {
    await pick(page, 'Sound level', '2: Quiet');
    await openMore(page);
    await group(page, 'Time of day (from recorded visits)').getByLabel('Morning (before 11:00)').check();
    await expect.poll(() => visibleNames(page)).toEqual(['Café Lumière']);
    await expect(page.locator('#insufficient')).toBeVisible();
  });
  test('official-only evidence, place type and facility filters', async ({ page }) => {
    await openMore(page);
    await group(page, 'Which information to use').getByLabel('Official assessments only').check();
    await pick(page, 'Sound level', '2: Quiet');
    await pick(page, 'Sound level', '3: Moderate');
    await expect(count(page)).toContainText('1 place matches.');
    expect(await visibleNames(page)).toEqual(['Riverside Library']);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await group(page, 'Place type').getByLabel('Library', { exact: true }).check();
    await expect(count(page)).toHaveText('1 place matches.');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await group(page, 'Facilities confirmed as present').getByLabel('Step-free access').check();
    await expect.poll(async () => (await visibleNames(page)).sort()).toEqual(['Central Station', 'Community Hub', 'Harbour Museum', 'Market Hall', 'Riverside Library']);
  });
  test('no matches shows an empty state with a way back', async ({ page }) => {
    await pick(page, 'Sound level', '1: Near-silent');
    await pick(page, 'Crowd level', '5: Packed');
    await expect(count(page)).toContainText('No places match.');
    await expect(page.locator('#no-match')).toBeVisible();
    expect(await page.locator('#results li.card:not([hidden])').count()).toBe(0);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(count(page)).toHaveText('10 places');
    await expect(page.locator('#no-match')).toBeHidden();
  });
  test('Clear filters resets every control and restores the full list', async ({ page }) => {
    await search(page).fill('lib');
    await pick(page, 'Sound level', '2: Quiet');
    await openMore(page);
    await group(page, 'Which information to use').getByLabel('Community contributions only').check();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(count(page)).toHaveText('10 places');
    expect(await search(page).inputValue()).toBe('');
    expect(await page.locator('#filters input:checked:not([type=radio])').count()).toBe(0);
    await expect(group(page, 'Which information to use').getByLabel('Automatic (official where available)')).toBeChecked();
    await expect(group(page, 'Time of day (from recorded visits)').getByLabel('Any time')).toBeChecked();
    expect(await page.locator('#results li.card:not([hidden])').count()).toBe(10);
  });
});

test.describe('behaviour and resilience', () => {
  test('the result count is a polite live region (not assertive) and filtered cards still link to profiles', async ({ page }) => {
    expect(await count(page).getAttribute('role')).toBe('status');
    expect(await count(page).getAttribute('aria-live')).not.toBe('assertive');
    await search(page).fill('library');
    await page.getByRole('link', { name: /View sensory profile for Fictional Riverside Library/ }).click();
    await expect(page.locator('h1')).toHaveText('Fictional Riverside Library');
  });
  test('works from the keyboard', async ({ page, browserName }) => {
    await group(page, 'Sound level').getByLabel('2: Quiet', { exact: true }).focus();
    await page.keyboard.press('Space');
    await expect(count(page)).toContainText('3 places match.');
    await page.keyboard.press(tabKey(browserName));
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).name)).toBe('r-sound_level');
  });
  test('checkbox and radio targets are at least 44px tall', async ({ page }) => {
    await openMore(page);
    const small = await page.$$eval('.choice', (els) => els.map((e) => e.getBoundingClientRect().height).filter((h) => h < 43.5));
    expect(small).toEqual([]);
  });
  test('if the API is unavailable the full list stays and filtering is clearly unavailable', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route('**/api/v1/locations', (r) => r.abort());
    await page.goto(new URL('/', process.env['SM_BASE_URL']).toString());
    await expect(page.locator('#filter-error')).toHaveText('Filtering is unavailable right now. The full list of places is still shown below.');
    expect(await page.locator('#results li.card:not([hidden])').count()).toBe(10);
    await expect(page.locator('#q')).toBeDisabled();
    await ctx.close();
  });
  test('a server error response also falls back to the full list', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route('**/api/v1/locations', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"SERVICE_UNAVAILABLE","message":"x","request_id":"r"}}' }));
    await page.goto(new URL('/', process.env['SM_BASE_URL']).toString());
    await expect(page.locator('#filter-error')).toBeVisible();
    expect(await page.locator('#results li.card:not([hidden])').count()).toBe(10);
    await ctx.close();
  });
});

test.describe('accessibility of the filters', () => {
  test('axe passes with filters collapsed, expanded and applied', async ({ page }) => {
    expect(await axeViolations(page)).toEqual([]);
    await openMore(page);
    expect(await axeViolations(page)).toEqual([]);
    await pick(page, 'Sound level', '2: Quiet');
    await expect(page.locator('#insufficient')).toBeVisible();
    await page.locator('#insufficient summary').click();
    expect(await axeViolations(page)).toEqual([]);
  });
  for (const theme of ['dark', 'contrast'] as const) {
    test(`axe passes with filters expanded in ${theme}`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('sm-theme', t), theme);
      await page.goto('/');
      await openMore(page);
      expect(await axeViolations(page)).toEqual([]);
    });
  }
  test('reflows at 320px with all filters open (no horizontal scrolling)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openMore(page);
    const o = await page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
    expect(o.s).toBeLessThanOrEqual(o.c + 1);
  });
  test('every control has an accessible name and every group a legend', async ({ page }) => {
    await openMore(page);
    const unnamed = await page.$$eval('#filters input, #filters select', (els) => els.filter((e) => !((e as HTMLInputElement).labels && (e as HTMLInputElement).labels!.length > 0)).map((e) => e.getAttribute('name')));
    expect(unnamed).toEqual([]);
    const noLegend = await page.$$eval('#filters fieldset', (els) => els.filter((f) => !f.querySelector(':scope > legend')).length);
    expect(noLegend).toBe(0);
  });
});
