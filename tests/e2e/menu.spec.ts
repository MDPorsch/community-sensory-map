// Navigation disclosure (owner request; GAP G-23): a "Menu" button on narrow screens with JavaScript, plain visible
// links otherwise. Covers keyboard use, focus order, hidden content not being focusable, targets, reflow and axe.
import { axeViolations, expect, selectMinHeight, tabKey, test } from './support.ts';
import type { Page } from '@playwright/test';

const NARROW = { width: 360, height: 640 };
const links = (page: Page) => page.locator('#site-menu .site-nav a');
const button = (page: Page) => page.locator('#menu-toggle');

test.describe('narrow screen with JavaScript', () => {
  test.use({ viewport: NARROW });

  test('starts collapsed: a labelled button, nothing inside is visible or focusable', async ({ page, browserName }) => {
    await page.goto('/');
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveText('Menu');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(button(page)).toHaveAttribute('aria-controls', 'site-menu');
    expect(await page.locator('#site-menu').count()).toBe(1);
    await expect(links(page).first()).toBeHidden();
    await expect(page.locator('#theme')).toBeHidden();
    // tab order: skip link, brand, Menu button, then straight into the page (never into the hidden links)
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press(tabKey(browserName));
      seen.push(await page.evaluate(() => (document.activeElement as HTMLElement).textContent?.trim().replace(/\s+/g, ' ').slice(0, 30) ?? ''));
    }
    expect(seen.slice(0, 3)).toEqual(['Skip to main content', 'Sensory Map', 'Menu']);
    expect(seen).not.toContain('How ratings work');
  });

  test('opens with a click, shows the links and Appearance, and closes again', async ({ page }) => {
    await page.goto('/');
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Explore', 'How ratings work', 'About']) await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
    await expect(page.locator('#theme')).toBeVisible();
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(links(page).first()).toBeHidden();
  });

  test('works from the keyboard: Enter and Space open it, Escape closes it and returns focus to the button', async ({ page }) => {
    await page.goto('/');
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Enter');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Space');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    await links(page).nth(1).focus(); // move focus inside the menu
    await page.keyboard.press('Escape');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(button(page)).toBeFocused();
  });

  test('is not a modal: no trap, the page behind stays reachable, and links navigate normally', async ({ page }) => {
    await page.goto('/');
    await button(page).click();
    await page.getByRole('link', { name: 'How ratings work' }).click();
    await expect(page.locator('h1')).toHaveText('How ratings work');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false'); // a new page starts collapsed
    await expect(page.locator('main')).toBeVisible();
  });

  test('marks the current page and all targets are at least 44px tall', async ({ page }) => {
    await page.goto('/guide');
    await button(page).click();
    await expect(page.locator('#site-menu a[aria-current="page"]')).toHaveText('How ratings work');
    const sizes = await page.$$eval('#menu-toggle, #site-menu a', (els) => els.map((e) => e.getBoundingClientRect().height));
    expect(sizes.filter((h) => h < 43.5)).toEqual([]);
    const sel = await page.locator('#theme').evaluate((e) => e.getBoundingClientRect().height);
    expect(sel).toBeGreaterThanOrEqual(selectMinHeight(test.info().project.name));
  });

  test('reflows at 320px with the menu open (no horizontal scrolling)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await button(page).click();
    const o = await page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
    expect(o.s).toBeLessThanOrEqual(o.c + 1);
  });

  test('resets itself when the window becomes wide', async ({ page }) => {
    await page.goto('/');
    await button(page).click();
    await page.setViewportSize({ width: 1024, height: 700 });
    await expect(button(page)).toBeHidden();
    await expect(links(page).first()).toBeVisible();
    // Wait for the actual reset while still wide: the media-query change event is dispatched on the next frame, so
    // narrowing again immediately would coalesce both resizes and never exercise the handler.
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await page.setViewportSize(NARROW);
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(links(page).first()).toBeHidden();
  });

  for (const [label, init] of [
    ['light', async () => {}],
    ['dark', async (p: Page) => { await p.addInitScript(() => localStorage.setItem('sm-theme', 'dark')); }],
    ['high contrast', async (p: Page) => { await p.addInitScript(() => localStorage.setItem('sm-theme', 'contrast')); }],
  ] as const) {
    test(`axe passes with the menu open and closed (${label})`, async ({ page }) => {
      await init(page);
      await page.goto('/');
      expect(await axeViolations(page)).toEqual([]);
      await button(page).click();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});

test.describe('wide screen', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('shows the links inline and no Menu button', async ({ page }) => {
    await page.goto('/');
    await expect(button(page)).toBeHidden();
    await expect(page.getByRole('link', { name: 'How ratings work' })).toBeVisible();
    await expect(page.locator('#theme')).toBeVisible();
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: NARROW });
  test('links are simply visible, there is no inert button, and the page has no horizontal scrolling', async ({ page }) => {
    await page.goto('/');
    await expect(button(page)).toBeHidden();
    for (const name of ['Explore', 'How ratings work', 'About']) await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
    // (axe needs JavaScript to run, so the no-JS markup is covered by the structural checks and the same HTML under axe elsewhere)
    const o = await page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
    expect(o.s).toBeLessThanOrEqual(o.c + 1);
  });
});
