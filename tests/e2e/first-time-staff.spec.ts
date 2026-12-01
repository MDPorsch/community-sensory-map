// A first-time charity representative, using ONLY what is on the screen (no typed addresses, no shortcuts): add a place, record
// an assessment, and moderate a visitor's experience. Each task must be reachable by following visible links and buttons from
// the "What needs doing" page in a handful of steps. This checks the way in, not the whole form (staff.spec.ts does that).
import { PUB, STAFF, asStaff, newPublishedPlace, share, tag } from './staff-support.ts';
import { expect, test } from './support.ts';
import type { Page } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });

/** How many pages were loaded since the counter was started: each click on a link is one. */
function counter(page: Page): () => number {
  let n = 0;
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) n += 1;
  });
  return () => n;
}

test('a reviewer adds a place from the first screen in two steps and sees what happens next', async ({ browser }) => {
  const { page, ctx } = await asStaff(browser, 'maya');
  await page.goto(`${STAFF()}/`);
  const loads = counter(page);
  const start = loads();
  await page.getByRole('link', { name: 'Add a place', exact: true }).click(); // on the first screen, in plain words
  await expect(page.getByRole('heading', { level: 1, name: 'Add a place' })).toBeVisible();
  expect(loads() - start).toBe(1);
  await expect(page.getByText('This adds a draft that only the team can see.')).toBeVisible(); // says what will happen
  const name = `Fictional First Time Cafe ${tag()}`;
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Address').fill('3 Beginner Road, Example City');
  await page.getByLabel('Type of place').selectOption({ label: 'Cafe or restaurant' });
  await page.getByRole('button', { name: 'Add the place' }).click();
  await expect(page.getByText('The place has been added as a draft. Nobody outside the team can see it yet.')).toBeVisible();
  // what to do next is on the page: a position is missing, and it says so in words, with where to add it
  await expect(page.getByText('Add a position first.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
  await ctx.close();
});

test('an assessor finds a place and reaches the assessment form from the first screen in three steps', async ({ browser }) => {
  const { page: maya, ctx: mctx } = await asStaff(browser, 'maya');
  const place = await newPublishedPlace(maya, 'Assessment');
  await mctx.close();

  const { page, ctx } = await asStaff(browser, 'alex');
  await page.goto(`${STAFF()}/`);
  await expect(page.getByRole('link', { name: 'Add a place', exact: true })).toHaveCount(0); // not offered to someone who cannot use it
  const loads = counter(page);
  const start = loads();
  await page.getByRole('link', { name: 'Record an assessment' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a place to assess' })).toBeVisible();
  await page.getByLabel('Find a place').fill(place.name);
  await page.getByRole('button', { name: 'Show places' }).click();
  await page.locator('tr', { hasText: place.name }).getByRole('link', { name: /^Assess/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Record an assessment' })).toBeVisible();
  expect(loads() - start).toBe(3);
  await expect(page.getByText('A colleague checks it before it counts.')).toBeVisible(); // says what will happen
  await expect(page.getByRole('button', { name: 'Save assessment' })).toBeVisible();
  await ctx.close();
});

test('a reviewer moderates a visitor\'s experience from the first screen in two steps', async ({ browser, request }) => {
  const { page, ctx } = await asStaff(browser, 'maya');
  const place = await newPublishedPlace(page, 'Moderation');
  const receipt = await share(request, place.id, `ZZ-FIRST-${tag()}`);
  await page.goto(`${STAFF()}/`);
  await expect(page.getByRole('link', { name: /To check/ })).toBeVisible();
  const loads = counter(page);
  const start = loads();
  await page.getByRole('link', { name: /To check/ }).click();
  await page.locator('ul.queue li', { hasText: receipt }).getByRole('link', { name: /Review/ }).click();
  expect(loads() - start).toBe(2);
  // the screen says what to check, shows what was sent, and has one obvious button
  await expect(page.getByRole('heading', { level: 3, name: 'Before you approve' })).toBeVisible();
  await expect(page.getByText('Is there any personal information in the notes')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('Approved. It now shows on the public page.')).toBeVisible();
  await ctx.close();
});

test('the way back is always on screen: every staff page has a heading, a skip link, a main menu and a visible way home', async ({ browser }) => {
  const { page, ctx } = await asStaff(browser, 'maya');
  for (const path of ['/', '/places', '/places/new', '/review/contributions', '/data', '/activity']) {
    await page.goto(`${STAFF()}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'To do' })).toBeVisible();
  }
  void PUB;
  await ctx.close();
});
