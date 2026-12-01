// X02/X04 (automated parts): reflow at 320 CSS px (WCAG 1.4.10 - equivalent to 400% zoom on a 1280px window),
// text-spacing override (1.4.12), page structure (one h1, no skipped heading levels, landmarks, titles, lang),
// keyboard basics (skip link, visible focus, tab order). Real devices and screen readers remain untested.
import { ROUTES, expect, ids, selectMinHeight, tabKey, test } from './support.ts';

const SPACING_CSS = '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} p{margin-bottom:2em !important}';

for (const route of ROUTES) {
  test.describe(route.name, () => {
    test('reflows at 320px with no horizontal scrolling', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(route.path);
      const overflow = await page.evaluate(() => {
        const el = document.scrollingElement as HTMLElement;
        const wide = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => e.getBoundingClientRect().right > el.clientWidth + 1 && !e.closest('.table-scroll')).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${e.className}`);
        return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, wide };
      });
      expect(overflow.scrollWidth, JSON.stringify(overflow.wide)).toBeLessThanOrEqual(overflow.clientWidth + 1);
    });

    test('survives the WCAG text-spacing override without horizontal scrolling', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await page.goto(route.path);
      await page.addStyleTag({ content: SPACING_CSS });
      const o = await page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
      expect(o.s).toBeLessThanOrEqual(o.c + 1);
    });

    test('has sound page structure', async ({ page }) => {
      await page.goto(route.path);
      expect(await page.locator('html').getAttribute('lang')).toBe('en-GB');
      expect(await page.title()).toMatch(/ \| Sensory Map$/);
      expect(await page.locator('h1').count()).toBe(1);
      expect(await page.locator('main').count()).toBe(1);
      expect(await page.locator('header').count()).toBe(1);
      expect(await page.locator('footer').count()).toBe(1);
      const levels = await page.$$eval('h1,h2,h3,h4,h5,h6', (hs) => hs.map((h) => Number(h.tagName.slice(1))));
      expect(levels[0]).toBe(1);
      levels.forEach((lvl, i) => {
        if (i > 0) expect(lvl, `heading ${i} (h${lvl}) follows h${levels[i - 1]}`).toBeLessThanOrEqual((levels[i - 1] as number) + 1);
      });
      expect(await page.locator('img:not([alt])').count()).toBe(0);
      // every table cell group has headers
      for (const t of await page.locator('table').all()) expect(await t.locator('th').count()).toBeGreaterThan(0);
    });
  });
}

test.describe('keyboard', () => {
  test('the skip link is the first tab stop, becomes visible and moves focus to main', async ({ page, browserName }) => {
    await page.goto('/');
    await page.keyboard.press(tabKey(browserName));
    const skip = page.locator('a.skip-link');
    await expect(skip).toBeFocused();
    const box = await skip.boundingBox();
    expect(box && box.y >= 0).toBe(true); // moved on-screen when focused
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });

  test('every focusable control shows a visible focus indicator of at least 3px', async ({ page, browserName }) => {
    await page.goto('/');
    const failures: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(tabKey(browserName));
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        return { tag: el.tagName.toLowerCase(), text: (el.textContent ?? '').trim().slice(0, 30), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
      });
      if (info && (info.style === 'none' || info.width < 3)) failures.push(`${info.tag} "${info.text}" outline ${info.style} ${info.width}px`);
    }
    expect(failures).toEqual([]);
  });

  test('tab order follows reading order on a profile and everything reachable by keyboard is visible', async ({ page, browserName }) => {
    await page.goto(`/locations/${ids['library']}`);
    const order: string[] = [];
    const invisible: string[] = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(tabKey(browserName));
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { text: el.textContent?.trim().slice(0, 25) ?? '', shown: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0 };
      });
      order.push(info.text);
      if (!info.shown) invisible.push(info.text);
    }
    expect(order[0]).toBe('Skip to main content');
    expect(order.slice(1, 4)).toEqual(['Sensory Map', 'Explore', 'How ratings work']);
    expect(invisible).toEqual([]); // no focus stops on invisible controls
  });

  test('touch targets for links and controls are at least 44px tall (native selects: 24px minimum in WebKit)', async ({ page, browserName }) => {
    await page.goto('/');
    const sizes = await page.$$eval('.site-header a, .site-header select, .site-footer a, .btn', (els) => els.map((e) => ({ t: (e.textContent ?? '').trim().slice(0, 12), tag: e.tagName.toLowerCase(), h: e.getBoundingClientRect().height })).filter((x) => x.h > 0)); // controls hidden by design (the narrow-screen Menu button) are covered by menu.spec.ts
    const small = sizes.filter((x) => x.h < (x.tag === 'select' ? selectMinHeight(browserName) : 43.5));
    expect(small).toEqual([]);
  });
});
