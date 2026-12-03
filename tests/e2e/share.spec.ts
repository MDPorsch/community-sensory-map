// Share an experience (owner decisions 1 Dec 2026): quick, optional, welcoming. Compact form: four skippable questions,
// when and what time of day with defaults ready, an optional "Add more details" section. One JSON request with an
// idempotency key; a retry is the same request. Contributions stay OFF in production: this server turns them on for the
// throw-away test database only (tests/integration/intake.test.ts proves the closed default and the server rules).
import type { Page, Route } from '@playwright/test';
import { expect, ids, test } from './support.ts';

const url = `/contribute/${ids['library']}`;
const chip = (page: Page, group: string, label: string) => page.getByRole('group', { name: group, exact: true }).getByLabel(label, { exact: true });

const ACCEPTED = JSON.stringify({ data: { status: 'pending', receipt: 'A1B2C3D4' } });

/**
 * Record every contribution request the page makes and answer it as the server does when it accepts one. The REAL server
 * rules (validation, caps, idempotency, pending-only storage) are proven in tests/integration/intake.test.ts; the daily
 * caps would stop dozens of browser tests from all posting to one place, so only one test below posts for real.
 */
async function capture(page: Page): Promise<Record<string, any>[]> {
  const seen: Record<string, any>[] = [];
  await page.route('**/api/v1/locations/*/contributions', async (route: Route) => {
    seen.push(route.request().postDataJSON() as Record<string, any>);
    await route.fulfill({ status: 202, contentType: 'application/json', body: ACCEPTED });
  });
  return seen;
}

test.describe('from a place to a sent experience', () => {
  test('the profile offers it, and the form has four short questions, every one skippable', async ({ page }) => {
    await page.goto(`/locations/${ids['library']}`);
    await page.getByRole('link', { name: 'Share your experience' }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Share your experience of Fictional Riverside Library');
    for (const q of ['How was the sound?', 'How bright was it?', 'How crowded was it?', 'How easy was it to step away or leave?']) {
      await expect(page.getByRole('group', { name: q, exact: true })).toBeVisible();
      await expect(page.getByRole('group', { name: q, exact: true }).getByLabel('Not sure')).toBeChecked(); // nothing is forced
    }
    await expect(page.getByRole('group', { name: 'When did you visit?' }).getByLabel('Today')).toBeChecked();
    await expect(page.getByRole('group', { name: 'What time of day?' }).getByLabel('Not sure')).toBeChecked();
    await expect(page.locator('#more-details')).not.toHaveAttribute('open', '');
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  });

  test('choosing an answer shows what it means in words; the answers go out as the five-level framework with skipped questions as null', async ({ page }) => {
    const seen = await capture(page);
    await page.goto(url);
    await chip(page, 'How was the sound?', 'Quiet').check();
    await expect(page.locator('[data-help="sound_level"]')).toHaveText('Quiet: low-volume conversation possible.');
    await chip(page, 'How crowded was it?', 'Few people').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await expect(page.locator('#receipt')).toHaveText(/^[0-9A-F]{8}$/);
    await expect(page.locator('#share-form')).toBeHidden();
    expect(seen).toHaveLength(1);
    const sent = seen[0]!;
    expect(sent['mode']).toBe('quick');
    expect(sent['ratings']).toEqual({ sound_level: 2, lighting_level: null, crowd_level: 2, exit_refuge: null });
    expect(sent['time_band']).toBe('unknown');
    expect(sent['request_id']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(sent['turnstile_token']).toBe('test-pass'); // the local test double, not a real check
  });

  test('"Add more details" is optional: using it sends the detailed form with null for what was skipped', async ({ page }) => {
    const seen = await capture(page);
    await page.goto(url);
    await page.locator('#more-details > summary').click();
    await chip(page, 'Was there a smell?', 'Strong').check();
    await page.getByLabel('Weather, if you were outdoors (optional)').fill('Dry');
    await page.getByLabel('Anything else worth knowing? (optional)').fill('Busy near the entrance at lunch.');
    await chip(page, 'How was the sound?', 'Loud').check();
    await chip(page, 'What time of day?', 'Midday').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    const sent = seen[0]!;
    expect(sent['mode']).toBe('detailed');
    expect(Object.keys(sent['ratings']).sort()).toEqual(['crowd_level', 'exit_refuge', 'lighting_level', 'lighting_quality', 'smell', 'sound_level', 'sound_predictability', 'visual_stimulation']);
    expect(sent['ratings']).toMatchObject({ smell: 4, sound_level: 4, sound_predictability: null, crowd_level: null });
    expect(sent).toMatchObject({ weather: 'Dry', general_note: 'Busy near the entrance at lunch.', time_band: 'midday' });
  });

  test('"Another day" asks for the date; "Yesterday" needs no typing', async ({ page }) => {
    const seen = await capture(page);
    await page.goto(url);
    await expect(page.locator('#other-date')).toBeHidden();
    await chip(page, 'When did you visit?', 'Another day').check();
    await expect(page.locator('#other-date')).toBeVisible();
    await chip(page, 'When did you visit?', 'Yesterday').check();
    await expect(page.locator('#other-date')).toBeHidden();
    await chip(page, 'How was the sound?', 'Moderate').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    const yesterday = await page.evaluate(() => document.getElementById('share-form')?.dataset['yesterday']);
    expect(seen[0]!['visit_date']).toBe(yesterday);
  });
});

test.describe('the real server', () => {
  test('accepts a real contribution as pending and gives a receipt (one place per engine, so the daily caps are never the test)', async ({ page }, testInfo) => {
    const place = ({ chromium: ids['cafe'], firefox: ids['hub'], webkit: ids['museum'] } as Record<string, string>)[testInfo.project.name] ?? ids['station'];
    await page.goto(`/contribute/${place}`);
    await chip(page, 'How was the sound?', 'Quiet').check();
    await chip(page, 'How bright was it?', 'Dim').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await expect(page.locator('#receipt')).toHaveText(/^[0-9A-F]{8}$/);
    // pending is not evidence: the public list is unchanged
    const list = (await (await page.request.get('/api/v1/locations')).json()) as { data: { locations: unknown[] } };
    expect(list.data.locations).toHaveLength(10);
  });
});

test.describe('welcoming, and safe to retry', () => {
  test('sending nothing says so kindly and sends nothing', async ({ page }) => {
    const seen = await capture(page);
    await page.goto(url);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('#share-error')).toHaveText('Choose at least one answer. You can skip the ones you are not sure about.');
    expect(seen).toHaveLength(0);
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test('a lost connection can be retried safely: the retry is the SAME request, so it cannot be recorded twice', async ({ page }) => {
    const bodies: string[] = [];
    let first = true;
    await page.route('**/api/v1/locations/*/contributions', async (route) => {
      bodies.push(route.request().postData() ?? '');
      if (first) {
        first = false;
        return route.abort('connectionfailed');
      }
      return route.fulfill({ status: 202, contentType: 'application/json', body: ACCEPTED });
    });
    await page.goto(url);
    await chip(page, 'How was the sound?', 'Quiet').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('#share-error')).toContainText('it will not be sent twice');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    expect(bodies).toHaveLength(2);
    expect(JSON.parse(bodies[0] as string).request_id).toBe(JSON.parse(bodies[1] as string).request_id);
  });

  test("the server's words are shown when a field is rejected, and nothing typed is echoed back", async ({ page }) => {
    await page.route('**/api/v1/locations/*/contributions', (route) =>
      route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields: { visit_date: 'Choose a date no later than today.' }, request_id: 'x' } }) }));
    await page.goto(url);
    await chip(page, 'How was the sound?', 'Quiet').check();
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('#share-error')).toHaveText('Choose a date no later than today.');
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test('the whole form works with the keyboard alone', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari tabs to links only with Option+Tab (G-24); covered by Chromium and Firefox');
    await capture(page);
    await page.goto(url);
    await chip(page, 'How was the sound?', 'Near-silent').focus();
    await page.keyboard.press('Space');
    await expect(chip(page, 'How was the sound?', 'Near-silent')).toBeChecked();
    await page.getByRole('button', { name: 'Send' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await expect(page.locator('#sent')).toBeFocused(); // focus moves to the confirmation
  });
});

test.describe('works on a phone, and degrades without JavaScript', () => {
  test.use({ viewport: { width: 360, height: 800 } });
  test('no horizontal scrolling and every choice is at least 44px tall', async ({ page }) => {
    await page.goto(url);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const small = await page.$$eval('#share-form .chip > span, #share-form .btn', (els) => els.map((e) => e.getBoundingClientRect().height).filter((h) => h > 0 && h < 43.5));
    expect(small).toEqual([]);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the form is not offered (it cannot work); a plain way to get in touch is', async ({ page }) => {
    await page.goto(url);
    await expect(page.locator('#share-form')).toBeHidden();
    await expect(page.getByText('Sharing needs JavaScript')).toBeVisible();
    await expect(page.getByRole('link', { name: 'contact us' })).toHaveAttribute('href', '/contact');
  });
});

test.describe('the list of places to share about', () => {
  test('lists every published place with a link to its form', async ({ page }) => {
    await page.goto('/contribute');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Share your experience');
    await expect(page.getByRole('link', { name: 'Fictional Riverside Library' })).toHaveAttribute('href', url);
    expect(await page.locator('.places-list a').count()).toBe(10);
  });
});
