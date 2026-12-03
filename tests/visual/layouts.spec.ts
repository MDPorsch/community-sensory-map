// Pixel comparisons of the primary layouts (VISUAL=1 npm run test:visual). The placeholder map is drawn from a fixed fixture, the data
// is the fixed fictional set, and animations are off, so a difference means the LAYOUT changed. Review a diff with your eyes: a
// changed baseline is a design decision, not a test to silence.
import type { Page } from '@playwright/test';
import { expect, ids, test } from '../e2e/support.ts';

const settle = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(900); // the placeholder map draws its tiles
};
const shot = { maxDiffPixelRatio: 0.012, animations: 'disabled' as const };
const theme = async (page: Page, t: string): Promise<void> => {
  await page.addInitScript((v) => localStorage.setItem('sm-theme', v), t);
};

test.describe('Explore', () => {
  for (const [name, w, h] of [['desktop-1440', 1440, 900], ['desktop-1024', 1024, 768], ['tablet-768', 768, 1024], ['phone-390', 390, 844], ['phone-320', 320, 640]] as const) {
    test(`${name}: toolbar, list and map`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      await settle(page);
      await expect(page).toHaveScreenshot(`explore-${name}.png`, shot);
    });
  }
  test('desktop with Preferences open', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await settle(page);
    await page.getByRole('button', { name: /^Preferences/ }).click();
    await expect(page).toHaveScreenshot('explore-preferences-1440.png', shot);
  });
  test('phone with a place chosen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await settle(page);
    await page.locator('#map .leaflet-marker-icon').first().click();
    await expect(page.locator('#peek .place')).toHaveCount(1);
    await expect(page).toHaveScreenshot('explore-phone-selected.png', shot);
  });
  test('no match', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await settle(page);
    await page.getByRole('searchbox').fill('zzzz');
    await expect(page.locator('#no-match')).toBeVisible();
    await expect(page).toHaveScreenshot('explore-no-match-1440.png', shot);
  });
  for (const t of ['dark', 'contrast']) {
    test(`${t} appearance`, async ({ page }) => {
      await theme(page, t);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await settle(page);
      await expect(page).toHaveScreenshot(`explore-${t}-1440.png`, shot);
    });
  }
});

test.describe('Understand and Share', () => {
  test('a place with official and visitor evidence, desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/locations/${ids['library']}`);
    await settle(page);
    await expect(page).toHaveScreenshot('profile-desktop-1440.png', { ...shot, fullPage: true });
  });
  test('a place with conflicting visitor reports, phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/locations/${ids['museum']}`);
    await settle(page);
    await expect(page).toHaveScreenshot('profile-conflict-390.png', { ...shot, fullPage: true });
  });
  test('a place with nothing recorded', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`/locations/${ids['leisure']}`);
    await settle(page);
    await expect(page).toHaveScreenshot('profile-empty-1024.png', { ...shot, fullPage: true });
  });
  test('the share form, phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/contribute/${ids['library']}`);
    await settle(page);
    await expect(page).toHaveScreenshot('share-390.png', { ...shot, fullPage: true });
  });
  test('the share form, desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/contribute/${ids['library']}`);
    await settle(page);
    await expect(page).toHaveScreenshot('share-1440.png', { ...shot, fullPage: true });
  });
});
