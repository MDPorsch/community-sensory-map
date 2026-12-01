# Test results

Actual results of commands run from the repository root under Node 24.23.0 on 1 Dec 2026 on branch `p2c/filters` (merged PRs #1–#5, plus PR #6 tracking documents, plus the filters). Nothing here is estimated. Requirement-to-test mapping: [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

## Latest full run

| Suite | Command | Scope | Result |
|---|---|---|---|
| Configuration | `npm run verify-config` | Both `wrangler.jsonc` files, contract copies, Node pin, tracked secrets | OK |
| Lint | `npm run lint` | 137 files, project rules incl. secret tripwire, invisible characters, pins | 0 violations |
| Traceability | `npm run docs:check` | 223 requirements: every `Done` row cites an existing test; all cited files exist; 30 acceptance ids present; summary current | OK |
| Type check | `npm run typecheck` | shared, scripts, tests, browser specs, both Workers, client | exit 0 |
| Unit | `npm run test:coverage` | 15 files | **475 passed**, 0 failed |
| Integration | `npm run test:integration` | 4 files: D1 schema and constraints, read layer, **real `wrangler dev` route tests**, db-local safety guards | **85 passed**, 0 failed |
| End-to-end | `PW_ALL_BROWSERS=1 npx playwright test --project=<engine> tests/e2e` | 96 tests × Chromium and Firefox | **192 passed**, 0 failed |
| Accessibility | `... --project=<engine> tests/accessibility` | 82 axe runs × Chromium and Firefox (WCAG 2.2 A/AA tags, no rules disabled) | **164 passed**, 0 failed |
| WebKit | CI only | same suites on Ubuntu | **Not run locally**: this Mac's screen was locked (`CGSSessionScreenIsLocked = Yes`), which breaks WebKit's synthesised mouse input — 26 false failures, reproduced with a bare `<button>` on a blank page. WebKit is verified by CI on every PR; the result is recorded on the PR |
| Dependencies | `npm audit --audit-level=high` | all direct and transitive | 0 vulnerabilities |
| Leak check | `pgrep -f 'sensory-map-test-\|workerd serve'` after the run | test servers | 0 left running |

**Total executed locally: 1,223 tests** (709 + 100 + 238 + 176). **Continuous integration (Ubuntu, all three engines including WebKit):** PR #8 (the review fixes) and PR #9 (designs and docs) both green on 1 Dec 2026 (7m06s and 6m52s). On #8: 18 unit files, 6 integration files (100 tests), end-to-end **357 passed** (119 × 3 engines) and axe **264 passed** (88 × 3 engines), 0 failed. Continuous integration on GitHub (Ubuntu, all three engines incl. WebKit): PRs #1–#6 and `main` after the merges — all green; the result for this branch is recorded on its PR.

## Coverage (unit tests only)

`vitest --coverage` over `packages/shared/src`: **95.3 % statements, 93.0 % branches, 97.3 % functions, 96.5 % lines**; the enforced floor is 85 % for each. Highest: `html`, `filtering`, `validation` (99 %), `aggregation` (98.7 %). Notes on what this number does and does not say:

- `db.ts` shows about 43 % here because the SQL is exercised by the **integration** suite (`db-read`, `db-volume`, `db-snapshot-drift`, `routes`), which is not part of the coverage run.
- `present.ts` is 71 %: some display helpers are only exercised through the route and browser tests.
- Coverage is a floor against neglect, not a measure of quality; the acceptance-test rows in the traceability matrix are the real map.

## What the browser suites check

- **axe (X01):** 16 routes and states × light (system), dark (system), dark (chosen), high contrast (chosen), forced colours; plus runtime theme change; plus a **canary** proving axe fails on a deliberately broken page.
- **Filters (DS-11, PR-32..34):** exact result sets for search (case/accent-insensitive), sort, sound/crowd/time/source/place-type/facility filters, OR within and AND across, "too little information" list, no-match state, Clear filters, polite live region, no focus theft, **no network request, URL change or storage while filtering**, API failure and 503 fall back to the full list, no-JS, keyboard, 44px targets, axe collapsed/expanded/applied in three themes, 320px reflow.
- **End-to-end (X02/X04 automated parts, U01, U04):** 320px reflow and the WCAG text-spacing override on every route; heading levels, landmarks, titles, table headers; skip link, focus visibility (≥ 3px), tab order, everything reachable by keyboard is visible, 44px targets (24px for native selects in WebKit); no-JS list and profile; theme persistence with blocked storage; reduced motion; hostile data inert; CSP blocks injected script; the mobile menu (Enter, Space, Escape, focus return, open/closed axe, reflow).

## History

| Date | Phase | Unit | Integration | E2E | Axe | Notes |
|---|---|---:|---:|---:|---:|---|
| 30 Nov | P1 | 285 | 48 | — | — | CI green (35 s) |
| 30 Nov | P2a | 424 | 77 | — | — | CI green; route tests against real Worker |
| 1 Dec | P2b | 424 | 77 | 183 | 246 | CI green (7m51s) with three engines |
| 1 Dec | P2c-1 menu | 440 | 77 | 219 | 246 | CI green (5m45s) |
| 1 Dec | P2c-2 tracking | 475 | 85 | 219 | 246 | + dependency allowlist, db-local guards, G-22 regression, traceability checker (3 engines, before the filters) |
| 1 Dec | P2c-3 filters | 475 | 85 | 96 × 2 | 82 × 2 | + 23 filter tests per engine; Chromium and Firefox local, WebKit in CI (screen locked locally) |
| 1 Dec | Review SM-001..005 | 709 | 100 | 119 × 2 | 88 × 2 | + card view, snapshot, header matrix, plain language, design tokens; volume, drift; 23 integrity tests and 6 axe states per engine. Chromium and Firefox local; CI green on three engines (357 e2e + 264 axe on #8) |

## Review remediation: what the new tests prove (1 Dec 2026)

| Finding | How it is proven | Mutation check (the test fails without the fix) |
|---|---|---|
| SM-001 | 14 unit tests (conflicting official and community evidence; an invariant over every fixture place, source and time band: a match is displayed with exactly the values it was matched on); 4 browser tests; axe on the new state | Re-showing the automatic summary fails the invariant and the regression test |
| SM-002 | 7 unit tests (reconcile: in sync, publication, archival, both at once, changed evidence, missing revision, fingerprint); 1 integration test against the real database (archive, publish and approve between two reads); 5 browser tests with the API altered | — |
| SM-003 | 48 unit tests (45 malformed-payload cases covering structure and invariants, a repeated id, never-throws, and a valid payload can always be filtered; plus 2 accepting the real read model); 8 browser malformed-payload tests; 4 injected part-way failures (reordering the list, writing the count, writing the no-match list, inside the filter logic) each restoring order, text, count and visibility | — |
| SM-004 | 73 tests: the real handler for 20 response classes × local, staging and production, the unknown-`APP_ENV` fail-safe, the wrangler blocks and `_headers`; 2 route tests against the real Worker and a real static asset | Disabling `withBaselineHeaders` fails 40 of the 73 (every staging and production case) |
| SM-005 | 13 integration tests on 30,090 synthetic rows (250 places): exact window, all-time last-observed, the query plan, the row budget, independence from doubling the history, boundary dates, official history, output identical to the old unbounded read | Replacing the `CROSS JOIN` with a plain join fails the plan and both cost tests (rows read 37,136 instead of 11,295) |

**Measured cost of the list read** (`npm run measure:d1`, local emulator, synthetic data, one run):

| Scenario | Rows | In window | Rows read before → now | Reduction | JS aggregation before → now | List views a day on the free tier before → now |
|---|---:|---:|---:|---:|---:|---:|
| Pilot start: 15 places, 2 years | 960 | 435 | 1,786 → 585 | 3.1× | 2.3 → 1.0 ms | 2,799 → 8,547 |
| Pilot cap: 250 places, 3 years | 30,090 | 9,030 | 54,931 → 11,295 | 4.9× | 27.8 → 11.3 ms | 91 → 442 |
| Stress: 250 places, 5 years | 100,300 | 18,060 | 181,351 → 20,340 | 8.9× | 64.4 → 20.9 ms | 27 → 245 |

An official profile read costs 55 to 118 rows and 7 queries whatever the volume. **Caveats, stated plainly:** these are emulator row counts (D1 counts rows scanned, which the emulator reports), Node timings not Workers timings, one run, and the free-tier limits are Cloudflare's published figures at the time of writing (5,000,000 rows read a day, 10 ms CPU per request: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)). At the 250-place ceiling a list view would still approach the CPU limit and exhaust the daily row allowance at a few hundred uncached views: **G-26**, not fixed by this change.

## Defects found by the tests (all fixed)

**Review work:** a plain `JOIN` made the windowed read only 1.5× cheaper (measurement, not review, found this; fixed with the driven join and pinned by a plan test) · two test-harness races in the new browser tests (a helper asserted a count the page had already updated; a route handler outlived its test) · the preference chips printed raw SVG as text and some tile phrases read badly (found by looking at the design screenshots, fixed before publishing them).

Appearance menu visible without JavaScript · Menu button rendered "undefinedMenu" (missing icon) · Menu button visible on wide screens (CSS order) · breadcrumb misalignment (found by screenshot review) · facility order depended on SQL ordering · heading levels skipped on visit lists · a bare `wrangler deploy` could have targeted production with local config · traceability test mis-counted the acceptance ids (30, not 26) · filters read radio groups as empty so evidence source and time of day were silently ignored (found by asserting exact result sets) · filter search box wider than 320px · menu reset test raced the media-query event.

## Not tested — and why

| Not tested | Reason |
|---|---|
| Screen readers (VoiceOver, NVDA), real iOS/Android devices, usability with neurodivergent contributors, independent audit | Human-only (T-X03, T-X04, DS-22, DS-24). **No WCAG conformance is claimed.** |
| Real Safari (the suite uses Playwright's WebKit); WebKit on this Mac while the screen is locked | Human check on a real device; CI covers Playwright's WebKit on Linux |
| Performance (page weight, LCP, CLS, Lighthouse, 4G profile) | Not measured yet (T-O04, planned P2c-5) |
| Map, forms, admin site, Turnstile, Access, rate limiting, publication rules | Not built yet (see the matrix: `Todo`) |
| Anything against staging or production | None exists; nothing is deployed |

## Reproduce

```sh
npm ci --ignore-scripts
npm run db:migrate:local && npm run db:seed:local
npm run check                                   # config, lint, traceability, typecheck, unit+coverage, integration
npx playwright install chromium firefox webkit  # first time only
PW_ALL_BROWSERS=1 npm run check:browser         # e2e + axe on three engines
```
