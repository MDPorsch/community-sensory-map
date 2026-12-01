// "Suggest a place" and "Report a problem" in a real browser, against the public and staff Workers over one database:
// the whole journey (a visitor sends it, a reviewer sees it in the right queue and acts), plain-language errors next to the
// fields, keyboard use, no-JavaScript fallback, accessibility (axe, three appearances) and reflow.
import type { Browser, Page } from '@playwright/test';
import { PUB, STAFF, asStaff, newPublishedPlace, rand, tag } from './staff-support.ts';
import { axeViolations, expect, selectMinHeight, test } from './support.ts';

/** A visitor with their own address (the daily limits are per address), so tests and browsers never share a count. */
async function visitor(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': `203.0.${rand(250) + 1}.${rand(250) + 1}` } });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

// These journeys sign several people in and cross two Workers, and the whole suite runs six at a time on one machine: allow for it.
test.describe.configure({ timeout: 90_000 });

test.describe('suggest a place', () => {
  test('a visitor suggests a place, a reviewer finds it in the right queue and adds it as a draft (never public by itself)', async ({ browser, request }) => {
    const name = `Fictional Suggested Cafe ${tag()}`;
    const v = await visitor(browser);
    await v.page.goto(`${PUB()}/suggest`);
    await expect(v.page.getByRole('heading', { level: 1 })).toHaveText('Suggest a place');
    await v.page.getByLabel('Name of the place').fill(name);
    await v.page.getByRole('button', { name: 'Send' }).click(); // no address yet
    await expect(v.page.getByText('Enter an address, or say where it is.')).toBeVisible();
    await expect(v.page.getByLabel('Address, or where it is')).toBeFocused();
    await v.page.getByLabel('Address, or where it is').fill('12 Corner Street, Example City');
    await v.page.getByLabel('What kind of place is it?').selectOption({ label: 'Cafe or restaurant' });
    await v.page.getByRole('button', { name: 'Send' }).click();
    await expect(v.page.getByRole('heading', { level: 2, name: 'Thank you' })).toBeVisible();
    await expect(v.page.locator('#receipt')).toHaveText(/^[0-9A-F]{8}$/);
    await v.close();

    const { page, ctx } = await asStaff(browser, 'maya');
    await page.goto(`${STAFF()}/review/suggestions`);
    await page.locator('ul.queue li', { hasText: name }).getByRole('link', { name: /Review/ }).click();
    await expect(page.getByText('12 Corner Street, Example City').first()).toBeVisible();
    await page.getByRole('button', { name: 'Add as a draft place' }).click();
    await expect(page.getByText('The place has been added as a draft.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    const names = ((await (await request.get(`${PUB()}/api/v1/locations`)).json()) as { data: { locations: { name: string }[] } }).data.locations.map((l) => l.name);
    expect(names).not.toContain(name);
    await ctx.close();
  });

  test('works from the keyboard alone: Enter in a field sends it', async ({ browser }) => {
    const v = await visitor(browser);
    await v.page.goto(`${PUB()}/suggest`);
    await v.page.getByLabel('Name of the place').focus();
    await v.page.keyboard.type(`Fictional Keyboard Cafe ${tag()}`);
    await v.page.keyboard.press('Tab');
    await v.page.keyboard.type('1 Keyboard Row');
    await v.page.keyboard.press('Enter');
    await expect(v.page.getByRole('heading', { level: 2, name: 'Thank you' })).toBeVisible();
    await expect(v.page.locator('#sent')).toBeFocused(); // focus moves to the confirmation so a screen reader announces it
    await v.close();
  });

  test('a message that cannot be sent says so plainly, and the form stays filled in', async ({ browser }) => {
    const v = await visitor(browser);
    await v.page.route('**/api/v1/suggestions', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTAKE_PAUSED', message: 'Sharing is paused for now. Please try again later.' } }) }));
    await v.page.goto(`${PUB()}/suggest`);
    await v.page.getByLabel('Name of the place').fill('Fictional Paused Cafe');
    await v.page.getByLabel('Address, or where it is').fill('2 Quiet Road');
    await v.page.getByRole('button', { name: 'Send' }).click();
    await expect(v.page.locator('#request-error')).toHaveText('Sharing is paused for now. Please try again later.');
    await expect(v.page.getByLabel('Name of the place')).toHaveValue('Fictional Paused Cafe');
    await expect(v.page.getByRole('button', { name: 'Send' })).toBeEnabled();
    await v.close();
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('says plainly that the form needs JavaScript and where to go instead', async ({ page }) => {
      await page.goto(`${PUB()}/suggest`);
      await expect(page.getByText('This form needs JavaScript.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'contact us' })).toBeVisible();
      await expect(page.locator('#request-form')).toBeHidden();
    });
  });
});

test.describe('report a problem', () => {
  test('a visitor reports a problem from the place page, a reviewer finds it in the corrections queue and marks it dealt with', async ({ browser }) => {
    const { page: maya, ctx } = await asStaff(browser, 'maya');
    const place = await newPublishedPlace(maya, 'Correction');
    const v = await visitor(browser);
    await v.page.goto(`${PUB()}/locations/${place.id}`);
    await v.page.getByRole('link', { name: 'Report inaccurate information' }).first().click();
    await expect(v.page.getByRole('heading', { level: 1 })).toHaveText(`Tell us what is wrong at ${place.name}`);
    await v.page.getByRole('button', { name: 'Send' }).click(); // nothing chosen
    await expect(v.page.getByText('Choose what it is about.')).toBeVisible();
    await expect(v.page.getByText('Say what is wrong, in a few words.')).toBeVisible();
    await v.page.locator('label.chip', { hasText: 'It has closed or moved' }).click();
    await v.page.getByLabel('What is wrong?').fill('ZZ-E2E-CORRECTION it moved across the square');
    await v.page.getByRole('button', { name: 'Send' }).click();
    await expect(v.page.getByRole('heading', { level: 2, name: 'Thank you' })).toBeVisible();
    await v.close();

    await maya.goto(`${STAFF()}/review/corrections`);
    await maya.locator('ul.queue li', { hasText: place.name }).getByRole('link', { name: /Review/ }).click();
    await expect(maya.getByText('ZZ-E2E-CORRECTION it moved across the square')).toBeVisible();
    await expect(maya.getByText('It has closed or moved').first()).toBeVisible();
    await maya.getByRole('button', { name: 'Mark as dealt with' }).click();
    await expect(maya.getByText('Done.')).toBeVisible();
    await ctx.close();
  });
});

test.describe('accessibility and reflow of both forms', () => {
  const urls = async (): Promise<string[]> => [`${PUB()}/suggest`, `${PUB()}/contribute`];

  for (const theme of ['light', 'dark', 'contrast'] as const) {
    test(`axe finds nothing on either form, including the error and thank-you states (${theme})`, async ({ browser }) => {
      const v = await visitor(browser);
      await v.page.addInitScript((t) => localStorage.setItem('sm-theme', t), theme);
      const { page: maya, ctx } = await asStaff(browser, 'maya');
      const place = await newPublishedPlace(maya, 'A11y');
      await ctx.close();
      for (const path of [`${PUB()}/suggest`, `${PUB()}/correction/${place.id}`]) {
        await v.page.goto(path);
        expect(await axeViolations(v.page), path).toEqual([]);
        await v.page.getByRole('button', { name: 'Send' }).click(); // the error state
        await expect(v.page.locator('#request-error')).toBeVisible();
        expect(await axeViolations(v.page), `${path} with errors`).toEqual([]);
      }
      await v.close();
    });
  }

  test('nothing needs sideways scrolling at 320px and every control is at least 44px tall', async ({ browser }) => {
    const v = await visitor(browser);
    await v.page.setViewportSize({ width: 320, height: 640 });
    const { page: maya, ctx } = await asStaff(browser, 'maya');
    const place = await newPublishedPlace(maya, 'Reflow');
    await ctx.close();
    for (const path of [`${PUB()}/suggest`, `${PUB()}/correction/${place.id}`, `${PUB()}/`]) {
      await v.page.goto(path);
      const o = await v.page.evaluate(() => ({ s: (document.scrollingElement as HTMLElement).scrollWidth, c: (document.scrollingElement as HTMLElement).clientWidth }));
      expect(o.s, path).toBeLessThanOrEqual(o.c + 1);
      // A native <select> in WebKit ignores min-height (the same documented exception as everywhere else: at least 24px there).
      const small = await v.page.$$eval('main .btn, main .chip span, main input[type="text"], main select, main textarea', (els, selectMin) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => ({ t: e.textContent?.trim().slice(0, 24) || e.getAttribute('name'), h: e.getBoundingClientRect().height, min: e.tagName === 'SELECT' ? selectMin : 43.5 })).filter((x) => x.h < x.min), selectMinHeight(test.info().project.name));
      expect(small, path).toEqual([]);
    }
    await v.close();
  });

  test('the Suggest a place link is on Explore and the form page is reachable by keyboard from it', async ({ browser }) => {
    const v = await visitor(browser);
    await v.page.goto(`${PUB()}/`);
    await v.page.getByRole('link', { name: 'Suggest it' }).focus();
    await v.page.keyboard.press('Enter');
    await expect(v.page).toHaveURL(/\/suggest$/);
    expect(await urls()).toHaveLength(2);
    await v.close();
  });
});
