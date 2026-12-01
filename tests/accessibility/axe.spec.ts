// X01: axe-core (WCAG 2.2 A/AA rule tags) on every public route and state, in every appearance, with no rule
// disabled and no region excluded. Automated checks find only part of the problems; they do not prove
// conformance and do not replace human testing with assistive technology (X03/X04, not done).
import { ROUTES, axeViolations, expect, test } from '../e2e/support.ts';
import type { Page } from '@playwright/test';

interface Mode {
  name: string;
  setup: (page: Page) => Promise<void>;
  colorScheme?: 'light' | 'dark';
}

const MODES: readonly Mode[] = [
  { name: 'light (system)', colorScheme: 'light', setup: async () => {} },
  { name: 'dark (system)', colorScheme: 'dark', setup: async () => {} },
  { name: 'dark (chosen)', colorScheme: 'light', setup: async (p) => { await p.addInitScript(() => localStorage.setItem('sm-theme', 'dark')); } },
  { name: 'high contrast (chosen)', colorScheme: 'light', setup: async (p) => { await p.addInitScript(() => localStorage.setItem('sm-theme', 'contrast')); } },
  { name: 'forced colours', colorScheme: 'light', setup: async (p) => { await p.emulateMedia({ forcedColors: 'active' }); } },
];

for (const mode of MODES) {
  test.describe(`axe: ${mode.name}`, () => {
    test.use({ colorScheme: mode.colorScheme ?? 'light' });
    for (const route of ROUTES) {
      test(`${route.name} (${route.path.replace(/[0-9a-f-]{36}/, ':id')})`, async ({ page }) => {
        await mode.setup(page);
        await page.goto(route.path);
        await page.waitForLoadState('networkidle');
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  });
}

test('axe also passes with the appearance menu changed after load', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#theme', 'contrast');
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('contrast');
  expect(await axeViolations(page)).toEqual([]);
});

// SM-001/SM-002/SM-003 states: a card re-described for another source and time of day, the out-of-date-list notice, and the
// failure message, in every appearance.
for (const mode of MODES) {
  test.describe(`axe states: ${mode.name}`, () => {
    test.use({ colorScheme: mode.colorScheme ?? 'light' });
    test('filtered cards and the stale-list notice', async ({ page }) => {
      await mode.setup(page);
      await page.route('**/api/v1/locations', async (route) => {
        const res = await route.fetch();
        const body = (await res.json()) as { data: { locations: unknown[] } };
        body.data.locations.pop(); // one place archived since the page was rendered
        await route.fulfill({ response: res, json: body });
      });
      await page.goto('/');
      await expect(page.locator('#stale-notice')).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
      await page.locator('#prefs-toggle').click();
      await page.locator('#more-prefs > summary').click();
      await page.getByRole('group', { name: 'Where the information comes from', exact: true }).getByLabel('Visitor reports', { exact: true }).check();
      await expect(page.locator('#results > li[data-filtered="true"]:not([hidden])').first()).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
      await page.getByRole('group', { name: 'Sound', exact: true }).getByLabel('Quiet', { exact: true }).check();
      await expect(page.locator('#prefs-count')).toBeVisible();
      expect(await axeViolations(page)).toEqual([]); // preferences open with a choice active
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });
}

test('axe: the filter failure message', async ({ page }) => {
  await page.route('**/api/v1/locations', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.goto('/');
  await expect(page.locator('#filter-error')).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('canary: the axe harness really detects violations (so zero results above are meaningful)', async ({ page }) => {
  await page.goto('/guide');
  await page.evaluate(() => {
    const bad = document.createElement('div');
    bad.innerHTML = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><p style="color:#bbb;background:#fff">Low contrast text</p><button></button>';
    document.querySelector('main')?.appendChild(bad);
  });
  const ids = (await axeViolations(page)).map((v) => v.id);
  expect(ids).toEqual(expect.arrayContaining(['image-alt', 'color-contrast', 'button-name']));
});
