# Test results

Actual results of commands run from the repository root under Node 24.23.0 on 1 Dec 2026 on branch `feat/p4-admin` (everything merged to `main` through PR #11, plus the admin Worker and staff interface, the suggestion and correction forms, the MapTiler preparation and the list-read performance work). Nothing here is estimated. Requirement-to-test mapping: [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

## Latest full run

| Suite | Command | Scope | Result |
|---|---|---|---|
| Configuration | `npm run verify-config` | Both `wrangler.jsonc` files, contract copies, Node pin, tracked secrets | OK |
| Lint | `npm run lint` | 219 files, project rules incl. secret tripwire, invisible characters, pins | 0 violations |
| Traceability | `npm run docs:check` | 253 requirements (9 Superseded): every `Done` row cites an existing test; all cited files exist; 30 acceptance ids present; summary current | OK |
| Type check | `npm run typecheck` | shared, scripts, tests, browser specs, both Workers, client | exit 0 |
| Unit | `npm run test:coverage` | 31 files | **798 passed**, 0 failed |
| Integration | `npm run test:integration` | 17 files: D1 schema and constraints, read layer, synthetic-volume cost, snapshot drift, the public intake, **the admin Worker and the public Worker running together over one database** (authentication with forged tokens, moderation, concurrency, official verification, audit, export, flags), suggestions and corrections, the database-side list count against the old path, the MapTiler path, **production isolation (the real Workers run as staging and production)**, **cache invalidation across two public processes**, a **local backup and restore rehearsal**, the staging seed on the real schema, real `wrangler dev` route tests | **206 passed**, 0 failed |
| End-to-end and accessibility | `PW_ALL_BROWSERS=1 npx playwright test --project=chromium --project=firefox --project=webkit` | 285 tests per engine (three engines this time: WebKit ran locally because the screen was unlocked): Explore (map, list, preferences, search), Understand (profile), Share, **the staff interface (sign-in, both roles, review, race, places, official verification, pause, export)**, **suggest a place and report a problem**, **the real-tiles map path**, integrity, reflow, keyboard, themes, no-JavaScript, and axe (WCAG 2.2 A/AA tags, no rules disabled) on every public and staff screen and state in every appearance | **854 passed**, 0 failed |
| WebKit | CI only | same suites on Ubuntu | **Not run locally**: this Mac's screen was locked (`CGSSessionScreenIsLocked = Yes`), which breaks WebKit's synthesised mouse input — 26 false failures, reproduced with a bare `<button>` on a blank page. WebKit is verified by CI on every PR; the result is recorded on the PR |
| Dependencies | `npm audit --audit-level=high` | all direct and transitive | 0 vulnerabilities |
| Leak check | `pgrep -f 'sensory-map-test-\|workerd serve'` after the run | test servers | 0 left running |

**Total executed locally: 1,858 tests** (798 + 206 + 854), coverage 93.7 % statements and 92.5 % branches. WebKit and the three-engine run happen in CI when the PR is opened (this Mac's locked screen, G-25).

## Coverage (unit tests only)

`vitest --coverage` over `packages/shared/src`: **94.5 % statements, 92.5 % branches, 95.1 % functions, 95.9 % lines**; the enforced floor is 85 % for each. Highest: `html`, `filtering`, `validation` (99 %), `aggregation` (98.7 %). Notes on what this number does and does not say:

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
| 1 Dec | P2d-3 frontend v2 | 668 | 113 | 248 × 2 (with axe) | incl. | Explore, map, preferences, profile, sharing, intake, lightweight list model, cache; Chromium and Firefox local |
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

## P2d-3: what the new tests prove

- **Explore:** the interface applies exactly the shared filter rules (expected sets come from the unit-tested engine applied to the same API data the page fetched), Preferences are collapsed on desktop and phone, pins are labelled keyboard targets, selecting a pin selects the place, the list is independently selectable, a missing map script or failing tiles leave a message, a retry and a working list.
- **Understand:** What to expect first, no numbers in the first view, eight tiles, "Worth knowing" from recorded evidence, collapsed detail, one primary action, no image or placeholder, unknown stays unknown.
- **Share:** four skippable questions, framework mapping with null for skipped, the detailed form only when extras are used, a retry reuses the same request id, the server's words are shown and nothing typed is echoed, keyboard, phone, no JavaScript.
- **Intake (real Worker and D1):** closed by default, Origin/MIME/size/malformed/unknown-place refusals, validation without echoing input, test-double verification (local only), idempotency, the 3-per-place cap with Retry-After and no raw address stored, pause, and that pending contributions never reach any public response.
- **Read path:** the lightweight list model is equivalent to the full model for every fixture place, filter state, source and time of day; at the 250-place ceiling the list payload is 166 KB raw (0.67 KB a place) and **5.4 KB gzip**, against 1.9 MB raw before; the 60-second cache never stores an error and can be switched off.

## Defects found by the tests (all fixed)

**P2d-3:** keyboard Enter did not select a map pin (Leaflet's own handling did not fire; fixed) · the map message was hidden inside the hidden map pane when the list was shown · the card's focus ring moved off the link (fixed so the link itself has the indicator) · three test-harness races (an immediate read before the 200 ms filter debounce, an `unroute` race, an XPath that does not see SVG elements) · the "list cache" made a database-down test pass from cache (the test now switches the cache off).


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

## Measurements (this phase)

Local, synthetic data, nothing deployed. Reproduce with `npm run measure:cpu` and `npm run measure:payload`.

**Worker processing for the list, first call in a fresh process (what a cold request pays)**

| Scenario | Every observation (before) | Counted in D1 (now) | Rows the Worker receives, before / now |
|---|---:|---:|---:|
| 15 places | 1.5 ms | 1.0 ms | 435 / 120 |
| 250 places, 3 years of history | 12.2 ms | 4.8 ms | 9,030 / 1,530 |
| 250 places, 5 years of history | 19.2 ms | 4.7 ms | 18,060 / 1,560 |

Rows **read** by D1 rise from about 10,300 to about 19,300 per uncached list view at 250 places (the grouping re-reads each row once); the free tier meters 5,000,000 rows a day. Real Worker CPU (D1 result handling, start-up) is not measurable locally (B-18).

**What visitors download (response bodies)**

| Places | List data raw / gzip / brotli | Explore page HTML raw / gzip / brotli |
|---:|---|---|
| 15 | 12.7 / 0.9 / 0.8 KB | 74.4 / 5.3 / 4.6 KB |
| 100 | 67.0 / 2.6 / 2.2 KB | 308.5 / 9.1 / 7.0 KB |
| 250 | 163.1 / 5.2 / 4.3 KB | 721.8 / 15.4 / 10.6 KB |

The 100 KB list budget holds raw up to about 150 places and compressed (how it is transferred) far beyond the ceiling. The Explore page passes the 500 KB transferred budget at every size; at 250 places its raw size (722 KB) is large for a low-end phone to parse. The one-place page is 33 KB raw, 4.8 KB gzip.

## Known test-environment limits

- **Local emulator, two Workers, one SQLite file:** concurrent writes from the public and admin Workers can fail with `SQLITE_BUSY` (found while writing the browser tests). Production D1 serialises writes. Staff and intake writes now repeat on that error (a failed batch commits nothing, so repeating is safe); `tests/integration/aggregate-sql.test.ts` and the concurrency tests pass with it.
- **Integration files share one build:** `tests/integration/global-build.ts` builds `dist/` once, because parallel files each rebuilding it deleted it under one another.

## Live verification on staging (2 Dec 2026, free plan, fictional data)

| Check | Result |
|---|---|
| Public site and team area deployed | Both answer; the team area refuses every page, asset and API call with 503 until Access is configured (also tested locally) |
| `npm run check:staging` (17 checks) | All pass: banner, no placeholder map, noindex, HSTS, strict CSP, real map key, no secrets in public settings, test token refused, team area turned away signed out, forged token refused, no preview sign-in |
| MapTiler (Dataviz Light) | Key accepted for the staging address and refused for any other (HTTP 403); 39 of 39 tiles loaded on desktop and phone sizes; attribution visible; 15 pins; keyboard selection works; no console errors; calm greyscale basemap |
| Worker CPU (tail, 143 sampled requests) | median 3 to 6 ms, 95th percentile 8 to 12 ms, highest 14 ms; 10 over 10 ms, none failed |
| D1 use | a full uncached list read is about 380 rows (free allowance: 5,000,000 a day); a place page about 100 |
| Cache invalidation on deployed infrastructure | a logged change was visible on 20 of 20 fresh requests at once, and its reversal likewise (changed in the real database with an audit row; reverted and cleaned up) |
| Backup and restore drill | export 90 KB, import into a new temporary database, all 9 tables identical row for row, indexes and triggers identical; temporary database and file deleted |
| Resources in the account | one D1 database, two staging Workers, one Turnstile widget; no production resource |
| **Not done (needs you)** | Access authentication and roles, the manual Turnstile submission and the contribution and moderation lifecycle (all need the Access values, staff and public tester access) |

## Real pilot places (2 Dec 2026, staging, free plan)

| Check | Result |
|---|---|
| Unit tests | 829 pass (new: the real places' identity, position, sources and honesty rules; the seed and guarded re-seed; the venue line on a profile) |
| Integration tests | 215 of 215 pass (18 files, 75 s on a quiet machine), including the migration's CHECK constraints (an impossible date slipped past the first version: `date()` is NULL and a NULL CHECK passes, fixed with `IS`), the real seed, and the guarded re-seed. An earlier run, while this Mac's load average was about 100, hit two 60-second timeouts (no assertion failed) |
| Browser tests | 560 end-to-end tests pass on Chromium, Firefox and WebKit; 98 accessibility checks pass on Chromium. A first Firefox and WebKit accessibility run hit 12 timeouts under the same machine load (no axe violation); repeated on a quiet machine, all 196 Firefox and WebKit accessibility checks pass (60 s) |
| Staging database after the re-seed | 15 places, all with ids written by the real seed, none "Fictional", all published as community places with operational status unknown; 14 link to a venue page, 12 also record the day it was read; 135 facility rows of which 54 are confirmed (the rest not confirmed); no observations, suggestions, corrections or audit entries; visitor sharing paused |
| Live site, desktop and phone | list shows exactly the 15 real places and no made-up one; 15 labelled markers, all inside the opening map view; real MapTiler tiles all loaded (9 of 9 desktop, 13 of 13 phone); attribution "MapTiler, OpenStreetMap contributors"; choosing each marker by keyboard selects its own place (15 of 15); no console errors; every profile loads with "Not yet assessed", no "No ... information yet" tiles, its own summary and the right venue line (date and link for 12, link only for 2, none for Saltwell Park) |
| `npm run check:staging` | all 17 checks pass (the banner now says the information comes from the venues and nothing has been assessed) |
| Found and fixed on the way | the "Test version" banner still said the places were made up; one request just after the deploy was answered by the previous version (edge propagation) and read "No information yet" |

## Redesign (Tyne & Sense) and the demonstration (3 Dec 2026)

| Check | Result |
|---|---|
| Unit tests | 927 pass (new: demonstration evidence and its guards, collision grouping, colour contrast for the new palette in every appearance, photographs and brand assets, the process-environment guard with 32 cases) |
| Integration tests | 223 pass in 19 files, including `demo-lifecycle`: the real stack with the demonstration data, a visitor's experience through the real endpoint (pending, then approved by a moderator and on the public page at once, with an audit row), a suggestion and a correction, the guarded reset restoring the demonstration exactly |
| Browser tests | 926 pass on Chromium, Firefox and WebKit (end-to-end and axe): includes 21 geometry assertions (`layout.spec.ts`: list and map top and bottom edges within 1 px, the 24 px gap, a third to two thirds, shared header, gutter and footer edges on nine pages at nine widths, no sideways overflow, no overlapping controls, preferences moving nothing, the map not resizing with results) and 6 vector-map tests (Chromium) |
| Visual regression | 15 baselines (`npm run test:visual`, Chromium on macOS, over the deterministic placeholder map), stable on a second run; compared only where a baseline exists |
| Static checks | typecheck, lint (350 files), `verify-config`, traceability (253 requirements) and `npm audit` (0 vulnerabilities) pass |
| Live, staging (deployed) | `npm run check:staging` 17 of 17; 43 live checks in real Chromium at desktop, tablet and phone sizes: the vector Outdoor v4 map, every one of the 15 places on it (own pin or inside a numbered group), pins plus group counts equal 15, groups open on request until the places stand alone, all MapTiler requests succeeded, attribution and logo shown, no console errors, and all 15 profiles load with their photograph, credit and source link (14) or a drawing labelled as one (Eldon Square) |
| Demonstration audit | `npm run demo -- audit`: the staging database holds no demonstration row |
| Measured (staging, real Chromium) | MapTiler request units a first load, desktop / phone: raster 512 px 140 / 60, vector 20 / 20; see docs/MAPPING.md for time, memory and the hills view |
| Not done (needs people) | human co-design, screen-reader and real-phone testing, cognitive-accessibility review (docs/DESIGN.md, BLOCKERS B-23) |

## Hosted demonstration on the staging address (3 Dec 2026, branch `feat/hosted-demo`)

Simulated ratings on the 15 real places, published on the existing public staging address by the owner's decision (ADR-0009). Everything below was run against the deployed site, except the gates.

| What | How | Result |
|---|---|---|
| Gates | `npm run check` (config, lint, docs, typecheck, unit with coverage, integration) | exit 0: 934 unit, 223 integration |
| Staging checks | `npm run check:staging` | 18 of 18 (adds: the profile says "simulated" and carries the demonstration banner); team area 503 for every signed-out request; the contribution endpoint refuses (sending off) |
| Live browser run, desktop 1440, tablet 768, phone 390 | a script against the deployed site, in Chromium, WebKit and Firefox | **126 of 126 in each engine**: the exact notice is visible; the vector Outdoor map is the engine and every MapTiler request succeeded; 15 places listed and 15 pins (pins plus group counts); every card shows ratings from the database and says "simulated" (15 of 15; 11 different evidence lines); search narrows list and pins together; every sound, light, crowd, sound-pattern, light-quality, smell, visual-activity and leaving choice used returns a non-empty, smaller set and the pins agree (counts differ: 1 to 6 of 15); source and time-of-day choices change the evidence wording to "simulated visitor reports" or "simulated assessments"; no console errors |
| Profiles, all 15 | the same run, in a 390 px browser | eight characteristics, the banner, "Simulated assessments", "Simulated visitor reports", "By time of day (simulated)", nothing claims official verification |
| Sharing | the same run | the share page answers 404 and there is no Share link while live submissions are off |
| Worker CPU on staging | `wrangler tail` while requesting every page, paced (51 events captured of 54 requests) | median 4 ms, 95th percentile 6 ms; places 4 ms median, highest 9 ms; list API median 1 ms; the home page median 6 ms with one cold first request at 24 ms. 1 of 51 over the free plan's 10 ms limit, none failed. An earlier unpaced run captured only 11 events (tail samples fast bursts): median 3 ms, highest 5 ms |

Not done, and not claimable from automation: human testing with assistive technology, real devices, and any cognitive-accessibility review. Screenshots from the deployed site: `docs/screenshots/hosted-demo/`.
