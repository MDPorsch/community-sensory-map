import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the REAL public Worker (wrangler dev) started by global-setup with a throw-away,
// fixture-seeded database. Chromium by default; set PW_ALL_BROWSERS=1 (CI) to add Firefox and WebKit.
const all = process.env['PW_ALL_BROWSERS'] === '1';
// Visual regression (VISUAL=1): pixel comparisons of the primary layouts against baselines made on THIS kind of machine and browser
// (baselines are per platform), over the deterministic placeholder map. The geometric assertions in tests/e2e/layout.spec.ts run everywhere;
// pixels depend on fonts and rendering, so they are compared only where a baseline exists.
const visual = process.env['VISUAL'] === '1';

export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'accessibility/**/*.spec.ts', ...(visual ? ['visual/**/*.spec.ts'] : [])],
  snapshotPathTemplate: '{testDir}/visual/__screenshots__/{platform}/{projectName}/{arg}{ext}',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  ...(process.env['CI'] ? { workers: 2 } : {}),
  reporter: [['list']],
  timeout: 30_000,
  use: { trace: 'off', video: 'off', screenshot: 'off' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(all
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
});
