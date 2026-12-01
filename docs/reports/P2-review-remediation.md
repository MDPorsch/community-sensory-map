# Phase report: independent review remediation and Product Direction v2

> Historical. The static design prototypes this report describes were replaced by the working application (`npm run preview`) once the direction was approved; see [P2d-frontend](P2d-frontend.md).

1 December 2026. PRs [#8](https://github.com/MDPorsch/community-sensory-map/pull/8) (fixes, stacked on #7) and [#9](https://github.com/MDPorsch/community-sensory-map/pull/9) (designs and docs, stacked on #8). Nothing deployed, no cost, no credentials, nothing merged.

## 1. What has been implemented

**Directives reviewed.** The two directives conflict in nine places (tabulated in [spec/07](../../spec/07-product-direction-v2.md), C1 to C9). The owner's order of work is followed: technical findings, then specifications, then designs for approval, then (not yet) frontend and the map.

**Technical findings** (each in its own commit, each with regression tests):

| Finding | What changed |
|---|---|
| SM-001 Medium: displayed evidence | A card's text is a pure function of the card and the evidence choice. The server renders the default; the browser recomputes the same view when the source or time of day changes. The line that says so starts "Showing ..." and is set apart. Test fixture: Market Hall is **loud** by official assessment and **quiet** by two visitors. |
| SM-002 Low: SSR/API drift | The API payload is reconciled with the cards actually on the page. An archived place is hidden, a newly published place is **not invented** (the visitor is told to refresh), changed evidence is detected and re-described from fresh data, and every count and match describes only visible cards. |
| SM-003 Low: failure recovery | The read model is validated (structure and invariants) before filtering. Everything that can fail runs before the page is touched; if anything fails the complete server-rendered list, order, text, count and visibility are restored and filtering is switched off with a clear message. |
| SM-004 Low: headers | One exit point guarantees the baseline on every Worker response (pages, JSON, GeoJSON, redirects, 404, 405, 503, unconfigured, last-resort 500, HEAD). HSTS follows `APP_ENV` alone: staging and production only, `max-age` only. Static assets carry the same value. Previously HSTS was missing from GeoJSON, redirects and every error. |
| SM-005 Medium: unbounded history | The 365-day window is applied in SQL; "last observed" stays all-time; official history is read separately (newest 20, the qualifying pair, an exact count, the newest date). See the measurements below. |
| Design refinement | Evaluated and **broadened by the owner** to every screen size. Recorded as DEC-018 and shown in the designs. Not adopted until you approve it. |

**Specification and decisions.** `spec/07-product-direction-v2.md` (new), ADR-0006, DEC-016 to 018 and DEC-043 to 049, gap items G-26 to G-30, blockers B-15 to B-17, owner gates A11 to A14, a `Superseded` status in the traceability matrix (nine requirements superseded, `PD-01` to `PD-20` and `SM-001` to `SM-UX` added; 249 requirements).

**Designs for your approval** (static, no-JavaScript prototypes using the real shared code and fictional data): (removed; see the preview). Home (map and list, phone and desktop), preferences open, place profile, share-an-experience question, dark and high-contrast. Plus `plain.ts`, a small tested helper that turns the existing evidence into plain-language phrases so the designs show real wording and the rule that limited evidence is never worded as a guarantee.

## 2. What has been tested, and the actual results

| Suite | Result |
|---|---|
| Lint, typecheck, config verification, traceability | 183 files 0 violations; clean; OK; 249 requirements all rules satisfied |
| Unit (+ coverage) | **709 passed** (was 475); 95.3 % statements, 93.0 % branches, floor 85 % |
| Integration (real D1 emulator and real `wrangler dev`) | **100 passed** (was 85) |
| Browser, Chromium and Firefox, locally | e2e **238** and axe **176**, all passed (was 192 and 164) |
| CI on GitHub, all three engines including WebKit | PR #8 and PR #9 **green**; on #8 end-to-end 357 and axe 264 passed (119 and 88 per engine), 0 failed. WebKit is not run locally (G-25) |
| Mutation checks | Disabling the header fix fails 40 of 73 header tests; reverting the driven join fails the plan and both cost tests |

**D1 cost of the list read, measured** (local emulator, synthetic data, one run; `npm run measure:d1`):

| Scenario | Rows read before → now | JS aggregation before → now | List views a day on the free tier |
|---|---:|---:|---:|
| 15 places, 2 years (pilot start) | 1,786 → 585 (3.1×) | 2.3 → 1.0 ms | 2,799 → 8,547 |
| 250 places, 3 years (30,090 rows) | 54,931 → 11,295 (4.9×) | 27.8 → 11.3 ms | 91 → 442 |
| 250 places, 5 years (100,300 rows) | 181,351 → 20,340 (8.9×) | 64.4 → 20.9 ms | 27 → 245 |

Doubling the old history changes the new read by under 2 %; the old read paid for all of it. My first attempt (just adding the date filter) was only 1.5× better, because the default query plan read every approved row; the measurement caught that, and the fix and a plan test are in.

## 3. Outstanding issues and technical debt

- **G-26 (important): windowing is necessary but not sufficient.** At the 250-place ceiling a list view still reads 11,000 to 20,000 rows and spends 11 to 21 ms aggregating in Node. Cloudflare's free plan allows 5,000,000 rows read a day and 10 ms of CPU per request ([D1](https://developers.cloudflare.com/d1/platform/limits/), [Workers](https://developers.cloudflare.com/workers/platform/limits/)). Fine at pilot start; not at the ceiling without a short edge cache and a slimmer read model. Not fixed here.
- **G-27:** one place is about 7.7 KB of JSON; 250 places is about 1.9 MB uncompressed against the spec's 100 KB list cap. Real compressed size is unmeasured.
- The real edge's HSTS behaviour cannot be verified without a deployment; the check to run afterwards is A14 in the owner gates.
- The current card still shows the old layout; it is about to be replaced (the logic underneath is reusable).
- Human work is still outstanding: screen readers, real devices, co-design, the formal audit.
- PRs #6 and #7 are still waiting for your merge; #8 and #9 stack on them.

## 4. Architectural or design deviations from the specification

- **Proposed, not adopted:** the public design in spec/04 and the visitor journey in spec/01 are replaced by spec/07 (nine requirements Superseded). `spec/04` has a pointer; the supplied package is otherwise unmodified.
- **Proposed, not adopted:** preferences collapsed by default on every screen size (spec/04 had them visible).
- Cards show a fixed three characteristics in a fixed order (proposal for comparison at a glance).
- The refuge line is omitted when unknown (spec/04 said "Not confirmed").
- `Superseded` is a new status in the traceability matrix (DEC-049).
- No change to the database, migrations or contracts.

## 5. Decisions or actions required from you

1. **Approve or change the designs.** (Done 1 Dec 2026: approved in principle; the prototypes were replaced by the working preview.)
2. Answer the seven questions at the end of [spec/07](../../spec/07-product-direction-v2.md): preferences collapsed everywhere; the single "based on" line; fixed or per-place card characteristics; the wording to test first; photography; who the contributors are.
3. Agree to the slimmer read model and a 60-second edge cache with the card redesign (G-26, G-27; recommended).
4. Still pending from before: merge PR #6, then PR #7 with "Create a merge commit". The new branch will be opened as stacked PRs and I will not merge them (DEC-020).
5. Which place types need weather in official assessments (G-20, B-12): park or garden, transport and leisure proposed.

## 6. Screenshots

(removed; see the preview): 01 and 02 home map (phone, desktop), 03 and 04 home list, 05 and 06 preferences open, 07 and 08 place profile, 09 and 10 share question, 11 home in dark, 12 profile in high contrast. The application's own screenshots are unchanged (the application has not been redesigned).
