// How the three forms drive the Turnstile widget, in a real browser against a Worker that has a (fictional) site key. The
// widget script is replaced by a stand-in served in place of Cloudflare's, so nothing leaves this machine; what is checked is OUR
// side: Managed mode and "interaction-only" (no visible challenge unless someone is asked to do something), the right action per
// form (the server insists on it), a short wait rather than a scolding when the check is still finishing, and a plain message
// when the check cannot run. The real service is checked separately (npm run staging:turnstile -- verify).
import { startServer } from '../integration/server.ts';
import type { Server } from '../integration/server.ts';
import { buildFixtures } from '../fixtures/index.ts';
import type { Page } from '@playwright/test';
import { expect, test } from './support.ts';

const lib = buildFixtures().names['library'] as string;
test.describe.configure({ mode: 'serial', timeout: 60_000 });
let server: Server;
test.beforeAll(async () => {
  server = await startServer({ sharing: true, vars: { TURNSTILE_SITE_KEY: 'stub-site-key', ENABLE_SUGGESTIONS: 'true', ENABLE_CORRECTIONS: 'true' } });
});
test.afterAll(async () => {
  await server?.stop();
});

type Behaviour = 'instant' | 'slow' | 'error' | 'never';
/** A stand-in for Cloudflare's script: records how it was asked to render, then behaves as told. */
async function standIn(page: Page, behaviour: Behaviour): Promise<void> {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.turnstile = { render: function (el, o) {
        window.__opts = o;
        if (${JSON.stringify(behaviour)} === 'instant') setTimeout(function () { o.callback('stub-token'); }, 50);
        if (${JSON.stringify(behaviour)} === 'slow') setTimeout(function () { o.callback('stub-token'); }, 1500);
        if (${JSON.stringify(behaviour)} === 'error') setTimeout(function () { o['error-callback']('600010'); }, 50);
      } };`,
    }),
  );
}
const options = (page: Page) => page.evaluate(() => (window as unknown as { __opts: Record<string, unknown> }).__opts);
const sentBody = async (page: Page, pattern: string): Promise<Record<string, unknown>[]> => {
  const bodies: Record<string, unknown>[] = [];
  await page.route(pattern, (route) => {
    bodies.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>);
    return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ data: { status: 'pending', receipt: 'ABCD1234' } }) });
  });
  return bodies;
};

test('each form renders the widget in Managed mode, interaction-only, with its own action, and sends the token', async ({ page }) => {
  const cases: [string, string, string][] = [['/suggest', 'suggest', '**/api/v1/suggestions'], [`/correction/${lib}`, 'correct', '**/corrections'], [`/contribute/${lib}`, 'contribute', '**/contributions']];
  for (const [path, action, pattern] of cases) {
    await standIn(page, 'instant');
    const bodies = await sentBody(page, pattern);
    await page.goto(`${server.base}${path}`);
    await expect(page.locator('#request-form, #share-form')).toHaveAttribute('data-verify', 'widget');
    await expect.poll(() => options(page)).toMatchObject({ sitekey: 'stub-site-key', action, appearance: 'interaction-only', theme: 'auto', 'refresh-expired': 'auto' });
    if (path === '/suggest') {
      await page.getByLabel('Name of the place').fill('Fictional Widget Cafe');
      await page.getByLabel('Address, or where it is').fill('1 Widget Road');
    } else if (path.startsWith('/correction')) {
      await page.locator('label.chip', { hasText: 'The address' }).click();
      await page.getByLabel('What is wrong?').fill('The number is wrong.');
    } else {
      await page.locator('label.chip', { hasText: 'Quiet' }).first().click();
    }
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Thank you' })).toBeVisible();
    expect(bodies[0]?.['turnstile_token']).toBe('stub-token');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('pressing Send while the check is still finishing waits a moment instead of scolding', async ({ page }) => {
  await standIn(page, 'slow');
  const bodies = await sentBody(page, '**/api/v1/suggestions');
  await page.goto(`${server.base}/suggest`);
  await page.getByLabel('Name of the place').fill('Fictional Quick Cafe');
  await page.getByLabel('Address, or where it is').fill('2 Quick Road');
  await page.getByRole('button', { name: 'Send' }).click(); // well before the stand-in calls back (1.5 s)
  await expect(page.getByRole('heading', { level: 2, name: 'Thank you' })).toBeVisible();
  expect(bodies).toHaveLength(1);
});

test('when the check cannot run, a plain message says so, nothing is sent and the form stays usable', async ({ page }) => {
  await standIn(page, 'error');
  const bodies = await sentBody(page, '**/api/v1/suggestions');
  await page.goto(`${server.base}/suggest`);
  await expect(page.locator('#request-error')).toContainText('The check that this is a person could not run. Please try again, or contact us instead.');
  await page.getByLabel('Name of the place').fill('Fictional Error Cafe');
  await page.getByLabel('Address, or where it is').fill('3 Error Road');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#request-error')).toBeVisible();
  expect(bodies).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(page.getByLabel('Name of the place')).toHaveValue('Fictional Error Cafe');
});

test('when the check never finishes, after a few seconds the person is told what to do, and nothing is sent', async ({ page }) => {
  await standIn(page, 'never');
  const bodies = await sentBody(page, '**/api/v1/suggestions');
  await page.goto(`${server.base}/suggest`);
  await page.getByLabel('Name of the place').fill('Fictional Never Cafe');
  await page.getByLabel('Address, or where it is').fill('4 Never Road');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#request-error')).toContainText('If a box has appeared, tick it, then press Send again.', { timeout: 15_000 });
  expect(bodies).toHaveLength(0);
});

test('when the check script cannot load at all, the person is told, and the list still works', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.goto(`${server.base}/suggest`);
  await expect(page.locator('#request-error')).toContainText('could not load');
  await page.goto(`${server.base}/`);
  expect(await page.locator('#results > li:not([hidden])').count()).toBeGreaterThan(5);
});
