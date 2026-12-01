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

**Total executed locally: 916 tests** (475 + 85 + 192 + 164). Continuous integration on GitHub (Ubuntu, all three engines incl. WebKit): PRs #1–#6 and `main` after the merges — all green; the result for this branch is recorded on its PR.

## Coverage (unit tests only)

`vitest --coverage` over `packages/shared/src`: **92.9 % statements, 92.3 % branches, 92.3 % functions, 94.4 % lines**; the enforced floor is 85 % for each. Highest: `html`, `filtering`, `validation` (99 %), `aggregation` (98.7 %). Notes on what this number does and does not say:

- `db.ts` shows 0 % here because it is exercised by the **integration** suite (`tests/integration/db-read.test.ts`, `routes.test.ts`), which is not part of the coverage run.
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

## Defects found by the tests (all fixed)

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
