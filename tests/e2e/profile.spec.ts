// Understand: the place profile (owner decisions 1 Dec 2026): a concise "What to expect" first, spacious tiles in words for
// all eight characteristics, significant things discoverable without reading a rating, detail (scores, history, method)
// in labelled collapsed sections, one primary action, recency and source without technical statistics, unknown stays
// unknown. Layout leaves room for a photograph later without a redesign; none is shown and no placeholder is drawn.
import { expect, ids, test } from './support.ts';

const profile = (key: string) => `/locations/${ids[key]}`;

test.describe('what to expect comes first, in words', () => {
  test('a concise lead, who says so, the quiet space, and eight characteristics', async ({ page }) => {
    await page.goto(profile('library'));
    const headings = await page.locator('main h2').allTextContents();
    expect(headings[0]).toBe('What to expect');
    await expect(page.locator('.lead')).toHaveText('Fictional summary: a large reading room and a smaller children area.');
    await expect(page.locator('.who')).toHaveText('Based on 2 visits by our team');
    await expect(page.locator('.callout', { hasText: 'Quiet space available' })).toBeVisible();
    expect(await page.locator('.row h3').allTextContents()).toEqual(['Sound', 'Light', 'Crowds', 'Sound pattern', 'Light quality', 'Smell', 'Visual activity', 'Leaving']); // the three main ones first, then the rest, each row with its five dots
    const expect_ = await page.locator('section[aria-labelledby="expect"]').innerText();
    expect(expect_).not.toMatch(/\bof 5\b|\d\.\d/); // no numbers in the first view
  });

  test('without a written summary the lead is built from the recorded evidence, already hedged', async ({ page }) => {
    await page.goto(profile('hall'));
    await expect(page.locator('.lead')).toHaveText('Sound recorded as loud. Light recorded as bright. Crowds recorded as busy.');
  });

  test('recency, source and uncertainty are there without technical statistics', async ({ page }) => {
    await page.goto(profile('hall'));
    const text = await page.locator('section[aria-labelledby="expect"]').innerText();
    expect(text).toMatch(/Recorded on 2 visits by our team, most recently \d{1,2} [A-Z][a-z]+ \d{4}\./);
    expect(text).toContain('a guide, not a promise');
    expect(text).toContain('Visitor reports are shown separately under More detail.'); // the two sources stay apart
    expect(text).not.toMatch(/median|distribution|framework|ordinal/i);
  });
});

test.describe('significant things are discoverable without reading a rating', () => {
  test('unpredictable sounds and difficulty leaving are called out from the recorded evidence', async ({ page }) => {
    await page.goto(profile('hall'));
    const worth = page.locator('.callout.note');
    await expect(worth).toContainText('Worth knowing');
    expect(await worth.locator('li').allTextContents()).toEqual(['Unpredictable sounds recorded', 'Can be hard to leave recorded']);
    await expect(page.locator('.row', { hasText: 'Leaving' })).toContainText('Recorded as hard to leave quickly');
    await expect(page.locator('.row', { hasText: 'Smell' })).toContainText('noticeably scented');
  });
  test('nothing is called out where nothing significant was recorded', async ({ page }) => {
    await page.goto(profile('library'));
    await expect(page.locator('.callout.note')).toHaveCount(0);
  });
});

test.describe('detail lives in labelled, collapsed sections', () => {
  test('five sections, all closed; opening Scores shows all eight dimensions with their numbers', async ({ page }) => {
    await page.goto(profile('library'));
    const titles = (await page.locator('details.more > summary').allInnerTexts()).map((t) => t.trim());
    expect(titles).toEqual(['Scores and ratings', 'Visits and assessments', 'Visitor reports', 'Facilities and quiet space', 'About this information']);
    for (const d of await page.locator('details.more').all()) await expect(d).not.toHaveAttribute('open', '');
    await page.locator('details.more > summary', { hasText: 'Scores and ratings' }).click();
    await expect(page.locator('.dimension')).toHaveCount(8);
    await expect(page.locator('.dimension').first()).toContainText(/\d of 5/);
  });
  test('visitor reports are separate from the team record, and facilities say "Not confirmed" rather than "No"', async ({ page }) => {
    await page.goto(profile('library'));
    await page.locator('details.more > summary', { hasText: 'Visitor reports' }).click();
    await expect(page.locator('details.more', { hasText: 'approved reports' })).toBeVisible();
    await page.locator('details.more > summary', { hasText: 'Facilities and quiet space' }).click();
    await expect(page.getByText('Not confirmed').first()).toBeVisible();
  });
  test('each section opens and closes with the keyboard', async ({ page }) => {
    await page.goto(profile('library'));
    const summary = page.locator('details.more > summary').first();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('details.more').first()).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await expect(page.locator('details.more').first()).not.toHaveAttribute('open', '');
  });
});

test.describe('one primary action, honest pictures, unknown stays unknown', () => {
  test('Share your experience is the only primary action; a place with no photograph shows a drawing that says it is a drawing', async ({ page }) => {
    await page.goto(profile('library'));
    await expect(page.locator('main .btn')).toHaveCount(1);
    await expect(page.locator('main .btn')).toHaveText('Share your experience');
    expect(await page.locator('main img').count()).toBe(0); // no photograph is licensed for a made-up place
    await expect(page.locator('.profile-media svg.art')).toHaveCount(1);
    await expect(page.locator('.profile-media figcaption')).toHaveText('A drawing of a kind of place, not a photograph of this venue.');
  });
  test('a place with no recorded information says so plainly and shows no ratings', async ({ page }) => {
    await page.goto(profile('leisure'));
    await expect(page.locator('.lead')).toHaveText('There is not enough information about this place yet.');
    await expect(page.locator('.tile')).toHaveCount(0); // not eight "No ... information yet" tiles: one calm line says it
    await expect(page.locator('.who')).toHaveText('Not yet assessed');
    await expect(page.locator('main')).not.toContainText('No sound information yet');
  });
  test('a temporarily closed place and an out-of-date review say so', async ({ page }) => {
    await page.goto(profile('hall'));
    await expect(page.locator('.notice', { hasText: 'Temporarily closed' })).toBeVisible();
    await page.goto(profile('park'));
    await expect(page.locator('.notice', { hasText: 'Review due' })).toBeVisible();
    await expect(page.locator('.who')).toHaveText(/visitor report/); // current evidence is the visitors', and the line says so
  });
});
