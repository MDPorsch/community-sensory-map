# P2a report — public read path

**Date:** 30 Nov 2026 · **Branch:** `p2/public-read` (stacked on `p1/baseline-core`) · Same toolchain as P1.

## Built
- **Public Worker** (`apps/public`): router with GET/HEAD only, one canonical trailing-slash 308, 405 + `Allow`, real 404s (no SPA fallback), fail-closed 503 for bad config and for database trouble (with `Retry-After`; no SQL, no stale or fake data).
- **JSON API** `/api/v1/{config,framework,locations,locations/:id,locations.geojson}` in the spec's `{data}` / `{error}` envelopes with request ids.
- **Server-rendered pages**: `/` (list of cards), `/locations/:id` (eight sensory sections with plain-text anchors, official visits with history separated, community counts and distribution tables, facilities and refuge, closure and review-due notices, disclaimer), `/guide`, `/about`, `/privacy` (explicit draft), `/accessibility` (no conformance claim), `/contact` (no invented addresses), neutral 404/503.
- **Read layer**: explicit-column D1 queries (never the private columns), strict config parser, profile read model, presentation helpers. SQL path verified equal to the pure in-memory path.
- **Design system**: tokens for light, dark, high contrast and system; forced-colours and reduced-motion handling; rating scales that always have text and a numeric label. Atkinson Hyperlegible (OFL) and Lucide icons (ISC) vendored with licences and checksums.
- **Progressive enhancement**: a tiny same-origin `theme-init.js` plus a bundled `theme.ts` (appearance in `localStorage` only; storage failures handled). No inline script anywhere.
- Build script (`npm run build`), `_headers` for static assets, `dev:public`/`dev:admin` scripts.

## Results (executed)
| Command | Result |
|---|---|
| `npm run check` | verify-config OK; lint 106 files / 0 violations; typecheck exit 0 |
| unit tests | 12 files, **424 passed** (adds config, http, presentation/read-model and a **computed WCAG contrast check: 110 assertions over six theme variants, all ≥ the required ratios**) |
| integration tests | 3 files, **77 passed**: 8 DB read-layer tests; **21 route tests against the real Worker** (`wrangler dev`) |
| Leak check | 0 leftover wrangler/workerd processes after both a passing and a deliberately failing run |

## Acceptance IDs
| ID | Status |
|---|---|
| A10 (public JSON/SSR/GeoJSON carry no private data) | ✅ public API, list, profile and GeoJSON; CSV export is admin (P4) |
| A02 (public Worker has no admin routes; draft/archived/IDOR => 404; identical 404 bodies) | ✅ public side |
| A03 (XSS/SQLi/traversal at the public read surface; no inline script/handlers) | ✅ read surface; write-side checks are P3 |
| D03 "old official history visible", D08 404 behaviour | ✅ now complete |
| O02 (bad config, DB down => honest 503) | ✅ for the public read path; tile quota/timeouts are P2b/P5 |
| U01 (no-JS list and profile) | ✅ server-rendered HTML asserted; ⏳ filter/map parts need P2b |
| U04 (themes, blocked storage, forced colours) | ⏳ tokens and CSS done and contrast computed; browser verification is P2b |
| X01 (axe on every route) | ⏳ **not run yet** - needs Playwright (P2b) |
| X02-X04 | ⏳ keyboard/AT/real-device testing not done; X03/X04 are human-only |
| O04 (performance) | ⏳ not measured yet |

## Findings
- **G-15 verified** (see gap log): unknown paths reach the Worker (neutral 404, full headers); static assets use `_headers`; trailing slashes get one 308.
- Fixed during review: facility order depended on SQL ordering (now canonical); heading levels skipped from h2 to h4 on visit lists (now h3/h4); a redirect lacked a request id.
- Harness lesson: parallel `wrangler dev` instances need distinct inspector ports; the harness now starts sequentially, tracks process groups and kills them on exit.
- G-22 (rare-band community statistics), G-23 (nav disclosure deviation) logged.

## Not done / open
No browser testing of any kind yet (no Playwright/axe, no screenshots, no performance numbers) - **the pages have not been looked at in a browser by this build's tests**. Filtering, the map and every form are not built. Human accessibility testing, co-design and all provider setup remain open (OWNER_GATES).
