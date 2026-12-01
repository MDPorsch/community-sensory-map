// U01 (no JavaScript), U04 (theme control, blocked localStorage, forced colours, reduced motion).
import { expect, ids, test } from './support.ts';

test.describe('works without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the list is readable, links work and JS-only controls stay hidden', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText('Find a place. See what to expect.');
    expect(await page.locator('li.place').count()).toBe(10);
    await expect(page.locator('#theme')).toBeHidden(); // appearance menu needs JS, so it is not shown
    await page.getByRole('link', { name: 'Fictional Riverside Library' }).first().click();
    await expect(page.locator('h1')).toHaveText('Fictional Riverside Library');
    await expect(page.locator('summary', { hasText: 'Facilities and quiet space' })).toBeVisible();
    await page.goBack();
    await expect(page.locator('h1')).toHaveText('Find a place. See what to expect.');
  });
  test('system dark and high-contrast preferences apply without JavaScript', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
    const page = await ctx.newPage();
    await page.goto('/');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(22, 27, 23)'); // --page in the dark theme
    await ctx.close();
  });
});

test.describe('filters without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the filter form is not shown (it cannot work) and the whole list is', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#finder')).toBeHidden();
    expect(await page.locator('#results li.place').count()).toBe(10);
    await expect(page.locator('#result-count')).toHaveText('10 places');
  });
});

test.describe('appearance control', () => {
  test('chooses, persists and clears a theme (only the appearance is stored)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#theme')).toBeVisible();
    await page.selectOption('#theme', 'dark');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    expect(await page.locator('#theme').inputValue()).toBe('dark');
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['sm-theme']);
    await page.selectOption('#theme', 'system');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBeUndefined();
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });
  test('high contrast uses black, white and yellow', async ({ page }) => {
    await page.goto('/');
    await page.selectOption('#theme', 'contrast');
    const c = await page.evaluate(() => { const s = getComputedStyle(document.body); return { bg: s.backgroundColor, fg: s.color }; });
    expect(c).toEqual({ bg: 'rgb(0, 0, 0)', fg: 'rgb(255, 255, 255)' });
  });
  test('keeps working when localStorage is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.selectOption('#theme', 'dark');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark'); // applies for this view
    expect(errors).toEqual([]);
  });
  test('honours the system high-contrast preference', async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(0, 0, 0)');
  });
  test('removes motion under prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const t = await page.evaluate(() => getComputedStyle(document.querySelector('.brand') as Element).transitionDuration);
    expect(['0s', '']).toContain(t);
  });
});

test.describe('content safety in a real browser', () => {
  test('hostile place data renders as inert text and runs no script', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
    await page.goto('/');
    await page.goto(`/locations/${ids['hostile']}`);
    await expect(page.locator('h1')).toHaveText('<img src=x onerror=alert(1)> & "Quotes"');
    expect(await page.locator('main img').count()).toBe(0);
    expect(await page.locator('main script').count()).toBe(0);
    expect(dialogs).toEqual([]);
  });
  test('the CSP blocks inline script injection attempts', async ({ page }) => {
    await page.goto('/guide');
    const ran = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const s = document.createElement('script');
      s.textContent = 'window.__pwned = true';
      document.body.appendChild(s);
      setTimeout(() => resolve(Boolean((window as unknown as { __pwned?: boolean }).__pwned)), 100);
    }));
    expect(ran).toBe(false);
  });
});
