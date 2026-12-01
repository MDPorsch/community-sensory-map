import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { buildFixtures } from '../fixtures/index.ts';
import { HOSTILE_ID } from '../fixtures/hostile.ts';

export const test = base.extend({
  baseURL: async ({}, use) => {
    const url = process.env['SM_BASE_URL'];
    if (!url) throw new Error('SM_BASE_URL is not set: global setup did not run');
    await use(url);
  },
});
export { expect };

const fx = buildFixtures();
export const ids = { ...fx.names, hostile: HOSTILE_ID } as Record<string, string>;

export interface Route {
  name: string;
  path: string;
}

/** Every public route and representative state: list, each profile variant, static pages, 404. */
export const ROUTES: readonly Route[] = [
  { name: 'explore list', path: '/' },
  { name: 'profile: official, current', path: `/locations/${ids['library']}` },
  { name: 'profile: official, stale (review due)', path: `/locations/${ids['park']}` },
  { name: 'profile: official, temporarily closed', path: `/locations/${ids['hall']}` },
  { name: 'profile: community, extreme conflict', path: `/locations/${ids['museum']}` },
  { name: 'profile: community, partial data', path: `/locations/${ids['cafe']}` },
  { name: 'profile: many contributions', path: `/locations/${ids['station']}` },
  { name: 'profile: no data', path: `/locations/${ids['leisure']}` },
  { name: 'profile: hostile markup in data', path: `/locations/${ids['hostile']}` },
  { name: 'share: choose a place', path: '/contribute' },
  { name: 'share: the form', path: `/contribute/${ids['library']}` },
  { name: 'guide', path: '/guide' },
  { name: 'about', path: '/about' },
  { name: 'privacy', path: '/privacy' },
  { name: 'accessibility', path: '/accessibility' },
  { name: 'contact', path: '/contact' },
  { name: 'not found', path: '/no-such-page' },
  { name: 'profile not found', path: `/locations/${ids['draft']}` },
];

export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Runs axe with the WCAG 2.2 A/AA rule tags; no rules are disabled and no regions are excluded. */
export async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n').slice(0, 2).join(' | ') ?? ''}`),
  }));
}

/**
 * Keyboard convention per browser: Safari on macOS only tabs to form controls by default and needs Option+Tab to reach
 * links and buttons (a real user setting), so tests press the key a real user of that browser would press.
 */
export function tabKey(browserName: string): string {
  return browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
}

/** Native <select> height: WebKit ignores min-height (WCAG 2.5.8 minimum is 24px; our preference is 44px). */
export function selectMinHeight(browserName: string): number {
  return browserName === 'webkit' ? 24 : 43.5;
}

/** Open the explore page and wait until the API response has been received and handled by the enhancement. */
export async function openExplore(page: Page): Promise<void> {
  const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/locations') && r.request().method() === 'GET');
  await page.goto('/');
  await expect(page.locator('#results > li')).toHaveCount(10); // the server rendered every place
  await (await answered).finished();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 80)));
}
