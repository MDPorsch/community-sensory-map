# P2c (part 1) report — mobile navigation menu

**Date:** 1 Dec 2026 · **Branch:** `p2c/nav-menu` (stacked on `p2b/browser-tests`) · requested by the owner (resolves gap G-23).

## Behaviour
- Narrow screens (< 40rem) **with JavaScript**: header shows the brand and a **Menu** button (`aria-expanded`, `aria-controls="site-menu"`). Opening reveals the links and the Appearance control; the current page is marked `aria-current`.
- **Escape** closes it and returns focus to the button. It is a disclosure, not a modal: no overlay, no focus trap, links navigate normally.
- Collapsed links are `display:none`, so they are neither visible nor focusable.
- Wide screens: links inline, no button. **Without JavaScript**: links are simply visible and there is no inert button.
- Growing the window while open resets the state.

## Verified (executed)
| Check | Result |
|---|---|
| `tests/e2e/menu.spec.ts` on Chromium, Firefox, WebKit | 12 tests × 3 engines = **36 passed** (collapsed/open, Enter/Space/Escape, focus order, targets ≥ 44px, 320px reflow with menu open, widening, wide screen, no-JS, axe open+closed in light/dark/high contrast) |
| Unit | + icon guard tests (16) |
| Visual review | rendered 360px closed and open; both read correctly |

## Defects the tests caught (both fixed before this PR)
1. The button rendered as **"undefinedMenu"**: the `menu` icon had not been added to the generated icon set. `icon()` now throws on an unknown name and unit tests assert every icon renders real SVG and every framework icon exists.
2. The button stayed visible on wide screens: `.btn { display:inline-flex }` is declared later and out-ranked the `display:none`. Fixed with a more specific selector.

## Not covered
Real Safari/iOS and screen-reader behaviour (X03/X04, human-only). No claim of WCAG conformance.
