// Regenerates docs/screenshots/admin-*.png: the staff interface, from the REAL admin Worker with FICTIONAL data and made-up
// staff (npm run docs:screenshots:admin). Needs Playwright browsers. Output is committed so reports can show the interface.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildFixtures } from '../tests/fixtures/index.ts';
import { buildAssets, startStack } from '../tests/integration/server.ts';

const out = resolve(import.meta.dirname, '../docs/screenshots');
mkdirSync(out, { recursive: true });
const ids = buildFixtures().names as Record<string, string>;

buildAssets();
const stack = await startStack({ signInPage: true });
const browser = await chromium.launch();
try {
  const shoot = async (who: 'maya' | 'alex', width: number, height: number, shots: { file: string; path: string; full?: boolean; scheme?: 'dark' }[]): Promise<void> => {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(`${stack.admin.base}/`);
    await page.getByRole('button', { name: `Sign in as ${who}` }).click();
    await page.getByRole('heading', { level: 1 }).waitFor();
    for (const s of shots) {
      await page.emulateMedia({ colorScheme: s.scheme ?? 'light' });
      await page.goto(`${stack.admin.base}${s.path}`);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.screenshot({ path: resolve(out, s.file), fullPage: s.full ?? false });
      process.stdout.write(`wrote ${s.file}\n`);
    }
    await ctx.close();
  };
  // the first pending visitor experience in the fixtures
  const queue = await (async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${stack.admin.base}/`);
    await page.getByRole('button', { name: 'Sign in as maya' }).click();
    await page.goto(`${stack.admin.base}/review/contributions`);
    const href = await page.getByRole('link', { name: /Review/ }).first().getAttribute('href');
    await ctx.close();
    return href ?? '/review/contributions';
  })();
  await shoot('maya', 1280, 900, [
    { file: 'admin-01-todo-desktop.png', path: '/' },
    { file: 'admin-02-review-desktop.png', path: queue, full: true },
    { file: 'admin-03-place-desktop.png', path: `/places/${ids['draft']}`, full: true },
    { file: 'admin-04-data-desktop.png', path: '/data', full: true },
  ]);
  await shoot('maya', 390, 844, [
    { file: 'admin-05-todo-mobile.png', path: '/' },
    { file: 'admin-06-review-mobile-dark.png', path: queue, scheme: 'dark', full: true },
  ]);
  await shoot('alex', 1280, 900, [{ file: 'admin-07-assess-desktop.png', path: `/places/${ids['cafe']}/assess`, full: true }]);
} finally {
  await browser.close();
  await stack.stop();
}
