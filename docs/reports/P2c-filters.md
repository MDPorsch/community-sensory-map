# Phase report — P2c-3 search and filters

**Date:** 1 Dec 2026 · **Branch:** `p2c/filters` (stacked on PR #6) · **PR:** #7

## 1. What has been implemented
- Search ("name, area or place type", case- and accent-insensitive), sort A–Z / Z–A, **quick filters** (sound, light, crowds, exit and refuge), **more filters** (the other four dimensions, place type, time of day, which evidence to use, facilities confirmed present), **Clear filters**, a polite live result count, a "too little information" list, and a no-match state.
- It is an enhancement over the complete server-rendered list: the client fetches the read model, runs the shared unit-tested rules, and only shows, hides and reorders the existing cards using DOM APIs. Without JavaScript the form is not shown and the whole list works. If the API fails, the full list stays and filtering is marked unavailable.
- Filter state lives in memory only: **no URL change, no storage, no network request while filtering** (asserted).

## 2. Tested, with actual results
Unit 475 · integration 85 · Chromium end-to-end 96 and axe 82 · Firefox 96 and 82 — all passed; lint 144 files 0 violations; typecheck clean; audit 0 vulnerabilities. 23 new filter tests per engine assert the **exact** places returned for each filter (derived from the unit-tested rules), keyboard use, 44px targets, axe collapsed/expanded/applied in three themes, 320px reflow, API failure and 503 fallback, no-JS. **WebKit was not run locally** (this Mac's screen is locked, which breaks WebKit input — G-25); CI runs it. Details: [TEST_RESULTS](../../TEST_RESULTS.md).

Defects the tests found, fixed: radio groups were read as empty, so "official only" and the time-of-day band were silently ignored; the search box overflowed at 320px; a menu test raced the browser's media-query event.

## 3. Outstanding issues and technical debt
- The map is not built, so filter state cannot yet be "preserved across list and map toggles" (DS-13 stays Partial).
- On phones the filter form pushes results below several screens; the spec asks for stacked quick filters, so I followed it. A collapsed-by-default option is worth testing with real users.
- Local WebKit runs are unreliable while the screen is locked (G-25).

## 4. Deviations from the specification
None new. (Filtering reuses the server-rendered cards rather than re-rendering them: DEC-041.)

## 5. Decisions or actions required from you
1. **Merge PR #6, then PR #7** with "Create a merge commit" (or tell me explicitly that I may merge my own PRs).
2. Optional UX call: should the quick filters start collapsed on phones so results appear sooner? (Spec says stacked and visible.)

## 6. Screenshots
`docs/screenshots/08-explore-filtered-desktop.png` and `09-explore-filtered-mobile.png` (also in [PROGRESS](../../PROGRESS.md)).
