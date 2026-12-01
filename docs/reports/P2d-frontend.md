# Phase report: P2d-3 frontend v2, the map, sharing, lightweight read path

1 December 2026. PR #11 (open for the owner; not merged by the agent). Fictional data only. Nothing deployed, no cost, no credentials, no live submissions.

**Try it:** `npm run preview` (one command, local only). It covers Explore, Understand and Share.

## 1. Implemented

- **Explore.** A short heading, a prominent search, **Map | List**, an optional **Preferences** control (collapsed on every screen size, with an active count and one Clear), a lazily loaded **Leaflet** map (pins are labelled keyboard targets; attribution always visible; zoom limit 18; restricted to the city bounds; a placeholder drawn locally until a MapTiler key exists, and only in local/test), and concise cards: name, type, Sound/Lighting/Crowds in a fixed order, quiet space where known, at most one contextual note from recorded evidence, one evidence line, one action. The server-rendered list remains the complete no-JavaScript fallback. A map or tile failure shows a message and a retry and never blocks the list.
- **Understand.** "What to expect" first, spacious tiles with words for all eight characteristics, a "Worth knowing" callout for unpredictable sounds, flickering or glaring light, strong smells and difficulty leaving, plain sentences for recency, source and uncertainty, and scores, visit history, visitor reports and method in five collapsed sections.
- **Share.** A compact form: four skippable questions, when and what time of day with defaults ready, optional "Add more details". The endpoint fails closed (flag, exact Origin, JSON, 16 KiB, strict validation that never echoes input, idempotency, caps, pause, verification) and stores **pending** only. Switched off in production; the preview turns it on for its own local server.
- **Wording** (provisional): Recorded as / Often reported as / Reported as; Quiet, Loud, Moderate brightness, Visual activity; "varies" when the recorded range spans bands; unknown stays unknown.
- **Read path.** Lightweight list model (about 0.67 KB a place; 5.4 KB gzip for 250 places, previously 1.9 MB raw), a 60-second public read cache, weather required by assessed environment.
- Design system v2 (warm ivory, soft sage, muted forest green) in light, dark and high contrast.

## 2. Tested (actual results, this machine)

| Suite | Result |
|---|---|
| Static gates (config, lint, traceability 253 requirements, typecheck) | clean |
| Unit | see [TEST_RESULTS](../../TEST_RESULTS.md) |
| Integration (real D1 and real Worker, including the whole intake) | see [TEST_RESULTS](../../TEST_RESULTS.md) |
| Chromium and Firefox: Explore, Understand, Share, integrity, axe in every appearance | see [TEST_RESULTS](../../TEST_RESULTS.md) |
| WebKit | CI only (this Mac's locked screen, G-25) |

Automated accessibility tests are not evidence that the experience is cognitively accessible or WCAG conformant.

## 3. Outstanding

- **Co-design.** Every wording, layout and flow choice is provisional until neurodivergent contributors (arranged through the project team and the partner) have reviewed it; the first-visit test in spec/07 is not run.
- **Moderation.** Contributions can be sent and stored as pending, but cannot be approved until the admin site (P4) exists.
- Suggestion and correction forms; a real MapTiler key (no real tiles have been loaded); screen readers and real devices; Turnstile has only been exercised through its local test double and the failure paths.
- G-26: a cold request at 250 places can still approach the free plan's CPU limit; SQL-side aggregation is the next step if the pilot nears that ceiling.

## 4. Deviations

The spec 01 "preview before sending" step is dropped (an unnecessary step for the contributor, DEC-053). Spec 04's public design and journey are replaced by spec/07. No schema or contract change.

## 5. Decisions needed from you

1. Try the preview and say what to change.
2. Merge PR #11 when you are satisfied (after CI); PR #10 (status docs) is also open.
3. Co-design: dates and participants through the project team (OWNER_GATES A13).
4. Next phase: P4 admin and moderation (so shared experiences can be reviewed), or more refinement of the public experience first.
