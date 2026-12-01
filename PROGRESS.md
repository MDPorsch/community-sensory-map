# Progress

**As of 1 Dec 2026.** Repository: <https://github.com/MDPorsch/community-sensory-map> (public). Nothing is deployed. No cost incurred. No credentials in the repository.

Live companions: [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md) · [REQUIREMENTS_TRACEABILITY](REQUIREMENTS_TRACEABILITY.md) · [TEST_RESULTS](TEST_RESULTS.md) · [DECISIONS](DECISIONS.md) · [BLOCKERS](BLOCKERS.md).

## At a glance

| Area | State |
|---|---|
| Public read experience | List, profiles, guide and supporting pages server-rendered; JSON API; themes; mobile menu; search and filters. **The map and the forms are not built yet**, and the interface is about to be redesigned (designs awaiting approval) |
| Shared logic | Validation, aggregation, filtering, dates, escaping, read model — complete for the public read path and fully unit-tested |
| Admin site and moderation | Scaffold only (fails closed with 503) |
| Public contributions | Not built (flags off, intake paused by default) |
| Automated tests | See [TEST_RESULTS](TEST_RESULTS.md) |
| Human testing (screen readers, real devices, co-design) | **Not done** — see [BLOCKERS](BLOCKERS.md) B-08, B-09 |
| Requirements | Summary table in [REQUIREMENTS_TRACEABILITY](REQUIREMENTS_TRACEABILITY.md#summary) (generated from the matrix) |

## Phase log

| Phase | Result | PR | Report |
|---|---|---|---|
| P0 Plan, gap log, owner gates | ✅ | [#1](https://github.com/MDPorsch/community-sensory-map/pull/1) | [P0](docs/reports/P0.md) |
| P1 Core, fixtures, tooling, CI | ✅ | [#2](https://github.com/MDPorsch/community-sensory-map/pull/2) | [P1](docs/reports/P1.md) |
| P2a Public Worker and design system | ✅ | [#3](https://github.com/MDPorsch/community-sensory-map/pull/3) | [P2a](docs/reports/P2a.md) |
| P2b Browser and axe verification | ✅ | [#4](https://github.com/MDPorsch/community-sensory-map/pull/4) | [P2b](docs/reports/P2b.md) |
| P2c-1 Mobile menu | ✅ | [#5](https://github.com/MDPorsch/community-sensory-map/pull/5) | [P2c menu](docs/reports/P2c-nav-menu.md) |
| P2c-2 Tracking documents and enforced traceability | ✅ merged | [#6](https://github.com/MDPorsch/community-sensory-map/pull/6) | [P2 checkpoint](docs/reports/P2-checkpoint.md) |
| P2c-3 Search and filters | ✅ merged | [#7](https://github.com/MDPorsch/community-sensory-map/pull/7) | [P2c filters](docs/reports/P2c-filters.md) |
| P2d-1 Review findings SM-001..005 | ✅ built; CI green on three engines (e2e 357, axe 264); merged | [#8](https://github.com/MDPorsch/community-sensory-map/pull/8) | [P2 review remediation](docs/reports/P2-review-remediation.md) |
| P2d-2 Product Direction v2: spec, ADR, designs | ✅ merged as a **proposal**; **awaiting your approval** | [#9](https://github.com/MDPorsch/community-sensory-map/pull/9) | [P2 review remediation](docs/reports/P2-review-remediation.md) |

## Implemented interfaces (screenshots, fictional data)

| | |
|---|---|
| ![Explore, desktop](docs/screenshots/01-explore-desktop-light.png) | ![Explore, mobile dark](docs/screenshots/02-explore-mobile-dark.png) |
| Explore list, desktop, light | Explore list, 360px, dark |
| ![Profile, desktop](docs/screenshots/03-profile-desktop-light.png) | ![Profile closed, mobile high contrast](docs/screenshots/04-profile-closed-mobile-high-contrast.png) |
| Official profile, desktop | Temporarily closed place, 360px, high contrast |
| ![Mobile menu](docs/screenshots/05-mobile-menu-open.png) | ![Review due](docs/screenshots/06-profile-review-due-desktop.png) |
| Mobile menu open | Review-due banner; community evidence shown because official visits are older than 365 days |
| ![Hostile data](docs/screenshots/07-hostile-data-rendered-as-text.png) | ![Filters desktop](docs/screenshots/08-explore-filtered-desktop.png) |
| Markup-like data shown as inert text | Search and filters applied (desktop): 3 places match, 2 have too little information |
| ![Filters mobile](docs/screenshots/09-explore-filtered-mobile.png) | |
| Filters on a 360px phone | |

## Design proposal awaiting approval

Mobile and desktop designs for the simpler, map-first product: [docs/design/v2/](docs/design/v2/) (open `home-map.html` in a browser, or see the screenshots). Fictional data, no JavaScript, not served by the application.

| | |
|---|---|
| ![Home map, phone](docs/design/v2/screenshots/01-home-map-mobile.png) | ![Home map, desktop](docs/design/v2/screenshots/02-home-map-desktop.png) |
| Home, map view, phone | Home, map view, desktop |
| ![Preferences, desktop](docs/design/v2/screenshots/06-preferences-desktop.png) | ![Profile, desktop](docs/design/v2/screenshots/08-place-desktop.png) |
| Preferences open (collapsed by default) | Place profile: what to expect first, detail in expandable sections |

All twelve screens (list view, share flow, dark and high contrast) are in [docs/design/v2/screenshots/](docs/design/v2/screenshots/).

## Next

1. **Your approval of the designs (B-15).** Until then the frontend and the map wait.
2. After approval: P2d-3 frontend rework (with the slimmer read model and a short edge cache), then the map as the homepage view (P2c-4), profile actions, then P3 public intake behind default-off flags.
3. PRs #6–#9 were merged into `main` on 1 Dec 2026 at the owner's instruction (merge commits). New PRs are **not** merged by the agent without an instruction (DEC-020). The designs are merged as a proposal only: merging them is not approval of them.
