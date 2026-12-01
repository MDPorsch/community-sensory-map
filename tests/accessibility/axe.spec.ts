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
