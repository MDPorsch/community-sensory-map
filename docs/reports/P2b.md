# P2b report — browser, accessibility and cross-browser verification (part 1)

**Date:** 1 Dec 2026 (UTC) · **Branch:** `p2b/browser-tests` (stacked on `p2/public-read`) · Playwright 1.65.1, axe-core 4.14.1 (`@axe-core/playwright`), Chromium, Firefox, WebKit.

## What this adds
Real-browser verification of everything P2a built, against the **real Worker** (`wrangler dev`, throw-away seeded database): a 16-route/state matrix (list, eight profile variants incl. stale/closed/no-data/hostile-markup, guide, about, privacy, accessibility, contact, two 404s).

| Suite | What it checks | Runs |
|---|---|---|
| `tests/accessibility/axe.spec.ts` (X01) | axe-core WCAG 2.2 A/AA tags, **no rules disabled, no regions excluded**, in light (system), dark (system), dark (chosen), high contrast (chosen) and forced colours; plus after changing appearance at runtime; plus a **canary** that proves axe does fail on a deliberately broken page | 82 per browser |
| `tests/e2e/reflow-structure.spec.ts` (X02/X04, automated parts) | 320px reflow with no horizontal scrolling; WCAG text-spacing override; one `h1`, no skipped heading levels, landmarks, `lang`, titles, table headers; skip link is first tab stop and moves focus; visible 3px focus on every control; tab order; touch-target heights | 61 per browser |
| `tests/e2e/theme-nojs.spec.ts` (U01/U04) | list and profile usable with JavaScript disabled; theme choice persists and stores only the appearance; blocked `localStorage` handled; system dark/high-contrast without JS; reduced motion; hostile data inert in a real browser; CSP blocks injected inline script | in the 61 |

## Results (executed, all three engines)
| Command | Result |
|---|---|
| `PW_ALL_BROWSERS=1 npm run check:browser` | e2e **183 passed** (3 × 61) and accessibility **246 passed** (3 × 82); 0 failures |
| `npm run check` | verify-config OK, lint 115 files / 0 violations, typecheck exit 0, unit **424** passed, integration **77** passed |
| Leak check | 0 leftover server processes |

## Defects found and fixed by these tests
1. **No-JS bug:** the Appearance menu was visible (and inert) when JavaScript was off, because a later `display:flex` overrode `.js-only`. Fixed (`.no-js .js-only { display:none !important }`).
2. Test-harness findings: Safari on macOS only tabs to links with Option+Tab and ignores `min-height` on native `<select>`; tests now follow each browser's real convention and the 24px WCAG 2.5.8 minimum applies to WebKit selects (**G-24**).
3. Visual review of rendered screenshots (desktop, 360px, dark, high contrast): found a misaligned breadcrumb separator; fixed.

## What this does NOT prove
- **Automated checks find only part of the problems and are not a conformance claim.** No screen-reader (VoiceOver, NVDA), real iOS/Android device, or person-in-the-loop testing has been done (X03/X04 remain open, human-only). WCAG conformance is **not** claimed anywhere.
- No performance measurement yet (O04). No filtering, map or forms are built, so U01's filter/map parts, U02 and U03 are not done.
- Firefox/WebKit here ran on macOS (WebKit = Playwright's build, not Safari itself); CI runs them on Ubuntu.

## Next
P2c: client-side search and filters with an accessible live count, the lazy Leaflet map with list parity and tile-failure fallback; performance budgets (O04). Then P3 (intake).
