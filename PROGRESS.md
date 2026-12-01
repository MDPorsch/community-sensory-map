# Progress

**As of 1 Dec 2026.** Repository: <https://github.com/MDPorsch/community-sensory-map> (public). Nothing is deployed. No cost incurred. No credentials in the repository. Companions: [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md) · [REQUIREMENTS_TRACEABILITY](REQUIREMENTS_TRACEABILITY.md) · [TEST_RESULTS](TEST_RESULTS.md) · [DECISIONS](DECISIONS.md) · [BLOCKERS](BLOCKERS.md).

## Try it

```sh
npm run preview     # one command; open the printed address; Ctrl+C stops it and deletes its data
```

The real public Worker, local only, with **fictional** places, a clearly labelled placeholder map and sharing switched on for that server only (production flags stay `false`). It covers the whole experience: **Explore** (map and list, search, collapsed Preferences), **Understand** (a place's profile), **Share** (the compact form; submissions are stored as *pending* in the local database only).

| | |
|---|---|
| ![Home, desktop](docs/screenshots/01-home-map-desktop.png) | ![Home, phone](docs/screenshots/02-home-map-mobile.png) |
| Home: search, Map and List, Preferences, the map and concise cards | Home on a phone; a pin chosen with the keyboard |
| ![Preferences](docs/screenshots/03-home-preferences-desktop.png) | ![Profile](docs/screenshots/04-profile-desktop.png) |
| Preferences open (collapsed by default); Quiet chosen | What to expect, "Worth knowing", eight characteristics in words |
| ![Profile dark](docs/screenshots/05-profile-mobile-dark.png) | ![Share](docs/screenshots/06-share-mobile.png) |
| Profile on a phone in the dark appearance | Share: four skippable questions, defaults ready |

## State

| Area | State |
|---|---|
| Public experience | Built to the v2 direction: home with an interactive map and list, collapsed preferences, concise cards, plain-language profiles, themes (light, dark, high contrast), mobile menu |
| Sharing | Compact form and the intake endpoint built and tested; **off in production** until partner, ethics and privacy approvals (B-07) |
| Read path | Lightweight list model (5.4 KB gzip for 250 places), 60-second public cache, windowed queries |
| Not built | Admin site and moderation (P4), suggestion and correction forms, aggregation at scale and backups (P5), release work (P6) |
| Automated tests | See [TEST_RESULTS](TEST_RESULTS.md) |
| Human testing and co-design | **Not done**: screen readers, real devices, neurodivergent contributors (arranged through the project team and the partner). Wording and layout are provisional until then |

## Phase log

| Phase | Result | PR |
|---|---|---|
| P0 Plan, gap log, owner gates | ✅ | [#1](https://github.com/MDPorsch/community-sensory-map/pull/1) |
| P1 Core, fixtures, tooling, CI | ✅ | [#2](https://github.com/MDPorsch/community-sensory-map/pull/2) |
| P2a Public Worker and design system | ✅ | [#3](https://github.com/MDPorsch/community-sensory-map/pull/3) |
| P2b Browser and axe verification | ✅ | [#4](https://github.com/MDPorsch/community-sensory-map/pull/4) |
| P2c-1 to P2c-3 Menu, tracking documents, search and filters | ✅ merged | [#5](https://github.com/MDPorsch/community-sensory-map/pull/5), [#6](https://github.com/MDPorsch/community-sensory-map/pull/6), [#7](https://github.com/MDPorsch/community-sensory-map/pull/7) |
| P2d-1 Review findings SM-001..005 | ✅ merged | [#8](https://github.com/MDPorsch/community-sensory-map/pull/8) |
| P2d-2 Product Direction v2: spec and decisions | ✅ merged; approved in principle | [#9](https://github.com/MDPorsch/community-sensory-map/pull/9) |
| P2d-3 Frontend v2, the map, sharing, lightweight list model, cache | ✅ built; open for the owner | PR #11 |

## Next

1. Your feedback on the preview. Then co-design sessions (arranged through the project team and the partner) before any choice is treated as final.
2. P4 admin and moderation (Access JWT, roles, queue, official publication, audit), so contributions can be reviewed; then suggestion and correction forms, P5 and P6.
3. Merging stays with you (DEC-020); the agent does not merge new PRs without an instruction.
