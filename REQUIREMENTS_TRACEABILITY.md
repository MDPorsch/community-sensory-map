# Requirements traceability

Every requirement in the supplied engineering package (`AGENTS.md`, `spec/01`–`06`, `contracts/*`, `OWNER_SETUP.md`), tracked against its implementation and tests. One row per requirement (related small rules are grouped). Source column: `01` = `spec/01-product.md`, `02` = architecture, `03` = data/API, `04` = design, `05` = security, `06` = testing/delivery, `AGENTS` = `AGENTS.md`, `OWNER` = `OWNER_SETUP.md`.

**The rule, enforced by `tests/unit/traceability.test.ts` and `npm run docs:check`:** a row may be `Done` only if it cites at least one automated test file that exists. Every file cited anywhere must exist. A requirement that is partly built stays `Partial`. People-only checks stay `Human`. Provider/owner actions stay `Gated`. After editing, run `npm run docs:traceability` to refresh the summary.

Last reviewed: 1 Dec 2026, after the independent engineering review (SM-001 to SM-005 resolved) and the Product Direction Change (spec/07, PD-01 to PD-20, nine requirements superseded). Companion documents: [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md), [PROGRESS](PROGRESS.md), [DECISIONS](DECISIONS.md), [BLOCKERS](BLOCKERS.md), [TEST_RESULTS](TEST_RESULTS.md).

## Summary

<!-- summary:start -->
| Status | Count | Share | Meaning |
|---|---:|---:|---|
| Done | 117 | 46% | Implemented and covered by automated tests that have been run and passed |
| Done-doc | 6 | 2% | A documentation or process requirement, met by the cited document (no code to test) |
| Partial | 65 | 26% | Some of the requirement is implemented and tested; the rest is not |
| Todo | 27 | 11% | Not implemented yet; planned in a later phase and not blocked |
| Gated | 22 | 9% | Needs an owner, partner or provider action before it can be completed |
| Human | 7 | 3% | Can only be verified by people (assistive technology, devices, co-design); never marked done by automation |
| Superseded | 9 | 4% | Replaced by the owner's Product Direction v2 (spec/07); the replacing PD- requirement is named; kept for provenance, not outstanding |
| **Total** | **253** | | |
<!-- summary:end -->

## Acceptance tests (spec 06 "Required tests")

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| T-D01 | 06 D01 | Invalid coordinates/enums, null vs 0, string/float ratings, impossible/future/old dates, unknown keys are rejected | Done | `packages/shared/src/validation.ts`, `packages/shared/src/dates.ts` | `tests/unit/validation.test.ts`, `tests/unit/dates.test.ts`, `tests/integration/schema.test.ts` |
| T-D02 | 06 D02 | Quick keys exactly 4, detailed exactly 8, hidden extra keys and all-null rejected, note limits, nine facilities in official | Done | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| T-D03 | 06 D03 | Approved-only, same-framework-only, published-only, inclusive 365-day window, null is not zero, old official history visible | Done | `packages/shared/src/aggregation.ts`, `packages/shared/src/read-model.ts`, `packages/shared/src/db.ts` | `tests/unit/aggregation.test.ts`, `tests/unit/present-readmodel.test.ts`, `tests/integration/routes.test.ts`, `tests/integration/db-volume.test.ts` |
| T-D04 | 06 D04 | Histogram medians: [0,2,0,0,2] gives 2 to 5, [1,0,0,0,0] gives 1, all null has no median, [0,2,2,0,0] gives 2 to 3 | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts` |
| T-D05 | 06 D05 | Source split, per-dimension vs per-submission counts, no unique-people claim, official and community never averaged, empty band is insufficient | Done | `packages/shared/src/aggregation.ts`, `packages/shared/src/filtering.ts` | `tests/unit/aggregation.test.ts`, `tests/unit/filtering.test.ts` |
| T-D06 | 06 D06 | Filter values OR, dimensions AND, mask semantics, null is insufficient, no filters returns all, no false match across separate visits | Done | `packages/shared/src/filtering.ts` | `tests/unit/filtering.test.ts` |
| T-D07 | 06 D07 | Time filter uses only the right band, unknown band overall only, time-only needs an observed visit, unknown facility is not present, refuge not inferred | Done | `packages/shared/src/filtering.ts`, `packages/shared/src/aggregation.ts` | `tests/unit/filtering.test.ts`, `tests/unit/aggregation.test.ts` |
| T-D08 | 06 D08 | Stable ordering, Unicode/diacritic search, reset, stale label from the visit not the update, closure and archive behaviour | Done | `packages/shared/src/filtering.ts`, `apps/public/src/app.ts` | `tests/unit/filtering.test.ts`, `tests/unit/aggregation.test.ts`, `tests/integration/routes.test.ts` |
| T-A01 | 06 A01 | Admin auth: unauthenticated asset/API denied, forged JWT, wrong aud/issuer/alg/exp/email, missing config, role separation | Done | `apps/admin/src/auth.ts`, `apps/admin/src/app.ts`, `packages/shared/src/config.ts` | `tests/integration/admin-auth.test.ts` |
| T-A02 | 06 A02 | Public Worker has no admin route, draft/archived/queue IDOR fails, role/source/status injection rejected | Partial | `apps/public/src/app.ts`, `packages/shared/src/validation.ts` | `tests/integration/routes.test.ts`, `tests/integration/db-read.test.ts`, `tests/unit/validation.test.ts` |
| T-A03 | 06 A03 | CSRF Origin/MIME, oversized body, SQLi and XSS payloads escaped, bad URL schemes, traversal | Partial | `packages/shared/src/html.ts`, `apps/public/src/app.ts`, `apps/public/src/intake.ts` | `tests/unit/html-canonical.test.ts`, `tests/integration/routes.test.ts`, `tests/e2e/theme-nojs.spec.ts`, `tests/integration/intake.test.ts` |
| T-A04 | 06 A04 | Turnstile invalid/expired/replayed/wrong hostname/action and network error leave no insert | Partial | `apps/public/src/turnstile.ts`, `apps/public/src/client/request.ts` | `tests/unit/turnstile.test.ts`, `tests/e2e/turnstile-widget.spec.ts`, `tests/integration/intake.test.ts`, `tests/integration/requests.test.ts`, `tests/integration/isolation.test.ts` |
| T-A05 | 06 A05 | Duplicate request id same payload same receipt, changed payload 409, concurrent submissions once, retry after lost response | Partial | `packages/shared/src/canonical.ts`, `apps/public/src/intake.ts` | `tests/unit/html-canonical.test.ts`, `tests/integration/intake.test.ts`, `tests/e2e/share.spec.ts` |
| T-A06 | 06 A06 | Atomic queue/day/key/location caps under parallel writes, pause race, counter expiry, no raw IP logs, 429 Retry-After | Todo | `packages/shared/src/intake.ts` | `tests/integration/intake.test.ts`, `tests/unit/ttl-cache.test.ts` |
| T-A07 | 06 A07 | Two moderators race one version gives one winner and one audit row, suggestion approval leaves no orphan, atomic facility update, rollback | Done | `apps/admin/src/store.ts`, `migrations/0001_initial.sql` | `tests/integration/admin-moderation.test.ts`, `tests/integration/schema.test.ts` |
| T-A08 | 06 A08 | Official publication rules: no self-approval, distinct date and band, wrong location, community source, missing partner approval, stale version, withdrawal demotes | Done | `apps/admin/src/store.ts`, `packages/shared/src/official.ts` | `tests/integration/admin-moderation.test.ts`, `tests/unit/admin-rules.test.ts` |
| T-A09 | 06 A09 | Community suggestion draft then publication only with flag and verified coordinates; flags and pause cannot be bypassed | Done | `apps/admin/src/store.ts` | `tests/integration/admin-moderation.test.ts`, `tests/integration/admin-flags.test.ts` |
| T-A10 | 06 A10 | Public JSON, SSR, GeoJSON and CSV contain no private notes, ids, audit or raw submissions; admin no-store; no credentials in bundles | Done | `apps/admin/src/api.ts`, `packages/shared/src/db.ts`, `apps/public/src/app.ts` | `tests/integration/admin-moderation.test.ts`, `tests/integration/admin-auth.test.ts`, `tests/integration/routes.test.ts`, `tests/unit/admin-rules.test.ts` |
| T-U01 | 06 U01 | Explore, filter, profile, map consistency, back links, no-JS list and profile readable, tile failure leaves the list | Partial | `apps/public/src/templates/explore.ts`, `apps/public/src/templates/profile.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/integration/routes.test.ts` |
| T-U02 | 06 U02 | Quick/detailed forms, preview, edit, submit, error recovery, no hidden ratings, CAPTCHA unavailable contact, disabled flag | Todo | — | — |
| T-U03 | 06 U03 | Suggestion and correction flows; moderator queue, official assessment, publish, export, pause | Done | `apps/admin/src/pages.ts`, `apps/admin/src/place-pages.ts`, `apps/public/src/templates/requests.ts` | `tests/e2e/staff.spec.ts`, `tests/e2e/requests.spec.ts`, `tests/integration/requests.test.ts` |
| T-U04 | 06 U04 | Themes, blocked localStorage, forced colours, reduced motion, empty/error/loading states, copy-link fallback | Partial | `apps/public/assets/css/styles.css`, `apps/public/src/client/theme.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/accessibility/axe.spec.ts`, `tests/integration/routes.test.ts` |
| T-X01 | 06 X01 | axe-core WCAG A/AA on all representative public and admin routes and states, no blanket exclusions | Partial | `tests/accessibility/axe.spec.ts` | `tests/accessibility/axe.spec.ts`, `tests/e2e/menu.spec.ts`, `tests/e2e/staff.spec.ts`, `tests/e2e/requests.spec.ts`, `tests/e2e/maptiler.spec.ts` |
| T-X02 | 06 X02 | Keyboard-only tasks, visible unobscured focus, skip link, no trap, native radios, error summary, map bypass | Partial | `apps/public/assets/css/styles.css` | `tests/e2e/reflow-structure.spec.ts`, `tests/e2e/menu.spec.ts` |
| T-X03 | 06 X03 | VoiceOver macOS/iOS and NVDA/Windows testing of labels, announcements, tables, forms, map alternative | Human | — | — |
| T-X04 | 06 X04 | Real iOS/Android, portrait/landscape, 320px/360px, 200% text, 400% zoom, touch targets, all themes | Human | — | — |
| T-O01 | 06 O01 | Staging/production separation, no live data, deploy only reviewed main, failed tests block deploy, bindings and secret names verified | Gated | `scripts/lib/config-rules.ts`, `.github/workflows/ci.yml`, `.github/workflows/staging.yml`, `scripts/lib/staging-overlay.ts` | `tests/unit/config-rules.test.ts`, `tests/unit/staging-overlay.test.ts`, `tests/unit/staging-guards.test.ts`, `tests/integration/isolation.test.ts` |
| T-O02 | 06 O02 | Tile quota/error, D1 failure, missing secrets, malformed public config, timeouts, rate limits degrade honestly with no write bypass | Partial | `apps/public/src/app.ts`, `packages/shared/src/config.ts` | `tests/integration/routes.test.ts`, `tests/integration/isolation.test.ts`, `tests/integration/cache-invalidation.test.ts`, `tests/e2e/maptiler.spec.ts`, `tests/e2e/turnstile-widget.spec.ts` |
| T-O03 | 06 O03 | Export and restore into an isolated DB, release rollback with compatible schema, no lost moderation history | Partial | `scripts/lib/staging-seed.ts` | `tests/integration/restore-rehearsal.test.ts`, `tests/integration/staging-seed.test.ts` |
| T-O04 | 06 O04 | Page weight under 500KB, usable under 2s on a defined 4G profile, LCP 2.5s or less, CLS 0.1 or less, Lighthouse 90 or more, list payload 100KB or less (see G-26, G-27) | Partial | `packages/shared/src/list-model.ts`, `packages/shared/src/db.ts`, `scripts/measure-payload.ts`, `scripts/measure-cpu.ts` | `tests/integration/db-volume.test.ts`, `tests/integration/aggregate-sql.test.ts` |

## AGENTS.md — engineering mandate

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| AG-01 | AGENTS | Deliver working software, not placeholders; each phase ends with tests and a commit report | Partial | `docs/reports/P2b.md`, `docs/reports/P2c-nav-menu.md` | `tests/unit/traceability.test.ts` |
| AG-02 | AGENTS | Use the specified simple stack: no React/Next/Django, ORM, microservices, Redis, paid APIs, accounts, geocoding, AI, tracking or analytics | Done | `package.json` | `tests/unit/dependencies.test.ts` |
| AG-03 | AGENTS | Inspect GitHub first; feature branches and PRs; protect main; no force push (one owner-approved exception recorded); no production deploy; manual gates if protection unavailable | Done-doc | `docs/decisions/ADR-0004-repository-and-approval-gates.md` | — |
| AG-04 | AGENTS | Node LTS 22/24, strict TypeScript, vanilla HTML/CSS/TS, Leaflet, Workers Static Assets + D1; exact pins, lockfile, SHA-pinned actions, compatibility date | Partial | `.node-version`, `package-lock.json`, `docs/decisions/ADR-0001-node-24-lts.md` | `tests/unit/lint-rules.test.ts`, `tests/unit/config-rules.test.ts`, `tests/unit/dependencies.test.ts` |
| AG-05 | AGENTS | No secrets, raw observations, rejected content, reviewer identities or private configuration in bundles, URLs, logs, issues or history; fakes only in tests; production cannot bypass auth or CAPTCHA | Partial | `scripts/lib/lint-rules.ts`, `packages/shared/src/db.ts` | `tests/unit/lint-rules.test.ts`, `tests/integration/db-read.test.ts`, `tests/integration/routes.test.ts` |
| AG-06 | AGENTS | Semantic HTML first; manual testing with people and assistive technology; no WCAG conformance claim before an audit | Partial | `apps/public/src/templates/layout.ts`, `apps/public/src/templates/pages.ts` | `tests/accessibility/axe.spec.ts`, `tests/e2e/reflow-structure.spec.ts` |
| AG-07 | AGENTS | Fail closed on missing write/admin config; public browse stays usable read-only; provider failure never removes the list; no paid features | Partial | `packages/shared/src/config.ts`, `apps/public/src/app.ts`, `apps/admin/src/worker.ts` | `tests/unit/config.test.ts`, `tests/integration/routes.test.ts` |
| AG-08 | AGENTS | Record deviations as ADRs; fictional fixtures; never alter the schema or contract silently | Done | `docs/decisions/ADR-0005-extra-dev-dependencies.md`, `migrations/0001_initial.sql` | `tests/unit/framework.test.ts`, `tests/unit/config-rules.test.ts` |
| AG-09 | AGENTS | Execute P0 to P6 in order; build the public read experience first | Partial | `IMPLEMENTATION_PLAN.md` | — |
| AG-10 | AGENTS | Final outputs: source, migrations, setup, passing tests, CI, runbook, MAINTENANCE.md, privacy/accessibility drafts with real contacts, data dictionary, test evidence, limitations, handover checklist, demo instructions, release note | Partial | `README.md`, `docs/data-dictionary/README.md`, `.github/workflows/ci.yml` | `tests/unit/traceability.test.ts` |

## 01 — Product requirements

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| PR-01 | 01 Purpose | Information service, not clinical; no medical or disability status requested | Done | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| PR-02 | 01 Scope | Read-only pilot: explore, map, filters, full profiles, guide, privacy, accessibility, contact; write flags default false | Partial | `apps/public/src/app.ts`, `packages/shared/src/config.ts` | `tests/integration/routes.test.ts`, `tests/unit/config.test.ts` |
| PR-03 | 01 Scope | Community mode (contribution, suggestion, correction, queue, aggregation) only after approval and privacy gate | Gated | — | — |
| PR-04 | 01 Scope | Separate default-off flag for community-only locations; approved suggestions stay draft when off | Partial | `packages/shared/src/config.ts` | `tests/unit/config.test.ts` |
| PR-05 | 01 Scope | Official mode: authenticated assessors enter, review and approve; two-day/two-band rules; no automatic badge | Done | `apps/admin/src/store.ts` | `tests/integration/admin-moderation.test.ts`, `tests/e2e/staff.spec.ts` |
| PR-06 | 01 Scope | Excluded: accounts, uploads, geocoding, tracking, live data, predictions, auto-publishing, paid features, multi-city, user HTML | Done | `package.json`, `apps/public/src/templates/layout.ts` | `tests/unit/dependencies.test.ts`, `tests/integration/routes.test.ts` |
| PR-07 | 01 Journeys | Visitor: list first, search and filter, cards, profile, optional map, guide, contact; no onboarding modal or account wall (replaced by PD-06: map and list equal, concise cards) | Superseded | `apps/public/src/templates/explore.ts`, `apps/public/src/templates/profile.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/integration/routes.test.ts` |
| PR-08 | 01 Journeys | Contributor journeys: share experience (quick/detailed, preview), suggest a place with duplicate search, correction | Partial | `apps/public/src/templates/contribute.ts`, `apps/public/src/templates/requests.ts` | `tests/e2e/share.spec.ts`, `tests/e2e/requests.spec.ts`, `tests/integration/requests.test.ts` |
| PR-09 | 01 Journeys | Moderator journey: sign in, queue, compare, approve or reject with reason, edit official fields, audit log | Done | `apps/admin/src/pages.ts` | `tests/e2e/staff.spec.ts` |
| PR-10 | 01 Roles | Staff allowlist roles; assessor cannot approve own observation; official publication needs a distinct second reviewer; partner approval recorded explicitly | Done | `apps/admin/src/store.ts`, `packages/shared/src/staff.ts` | `tests/integration/admin-moderation.test.ts`, `tests/integration/admin-auth.test.ts` |
| PR-11 | 01 Locations | Fixed location types; only public venues in approved geography; exclusions for schools, homes, medical, worship | Partial | `packages/shared/src/framework.ts`, `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts`, `tests/integration/schema.test.ts` |
| PR-12 | 01 Locations | Stable UUID ids never reused; lifecycle draft/published/archived; verification community/official; temporary closure is a separate state | Done | `migrations/0001_initial.sql`, `apps/public/src/templates/explore.ts` | `tests/integration/schema.test.ts`, `tests/integration/routes.test.ts` |
| PR-13 | 01 Locations | WGS84 GeoJSON [longitude, latitude]; coordinates verified by a moderator and required for publication | Partial | `apps/public/src/app.ts`, `migrations/0001_initial.sql` | `tests/integration/routes.test.ts`, `tests/integration/schema.test.ts` |
| PR-14 | 01 Locations | Archive removes discovery and gives a neutral 404 with no leak | Done | `packages/shared/src/db.ts`, `apps/public/src/app.ts` | `tests/integration/db-read.test.ts`, `tests/integration/routes.test.ts` |
| PR-15 | 01 Framework | Eight categories in framework order from contracts/framework.json; ordinal 1 to 5 or null; never present 5 as bad or 1 as good; number plus label | Done | `packages/shared/src/framework.ts`, `contracts/framework.json` | `tests/unit/framework.test.ts`, `tests/unit/present-readmodel.test.ts` |
| PR-16 | 01 Framework | Framework version on every observation; never combine rubrics | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts` |
| PR-17 | 01 Framework | Null is not zero; facilities are not inferred from ratings | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts`, `tests/unit/filtering.test.ts` |
| PR-18 | 01 Framework | Notes: official source notes required for smell, exit/refuge and any 4 or 5; community notes 300 characters, general 500, factual only | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| PR-19 | 01 Framework | Raw community notes stay private; no raw comment ever displayed | Done | `packages/shared/src/db.ts`, `packages/shared/src/read-model.ts` | `tests/integration/db-read.test.ts`, `tests/integration/routes.test.ts`, `tests/unit/present-readmodel.test.ts` |
| PR-20 | 01 Context | Visit date in city local time, not future, weekday derived, time bands, unknown band for community only, community max age 365 days | Done | `packages/shared/src/dates.ts`, `packages/shared/src/validation.ts` | `tests/unit/dates.test.ts`, `tests/unit/validation.test.ts` |
| PR-21 | 01 Context | Date validation in the city time zone using Intl parts | Done | `packages/shared/src/dates.ts` | `tests/unit/dates.test.ts` |
| PR-22 | 01 Context | Public date precision: official individual visit dates; community shows only a count and newest date | Done | `packages/shared/src/read-model.ts`, `apps/public/src/templates/profile.ts` | `tests/unit/present-readmodel.test.ts`, `tests/integration/routes.test.ts` |
| PR-23 | 01 Forms | Quick form 4 dimensions, detailed 8; switching modes keeps input in memory; preview shows only submitted fields; no persistent drafts | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| PR-24 | 01 Forms | Official form records all 8 categories and all 9 facilities with context; at least one rated; no wholly unrated category across the pair without a recorded exception | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| PR-25 | 01 Forms | Public profiles display missing data explicitly | Done | `apps/public/src/templates/profile.ts` | `tests/integration/routes.test.ts` |
| PR-26 | 01 Facilities | Nine facilities with present/absent/unknown, detail, verified date, source; quiet hours only if venue-advertised; community facility input is evidence only | Partial | `apps/public/src/templates/profile.ts`, `packages/shared/src/db.ts` | `tests/integration/routes.test.ts`, `tests/integration/db-read.test.ts` |
| PR-27 | 01 Facilities | Refuge status maintained separately with note and date, never derived from the exit score | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts` |
| PR-28 | 01 Aggregation | Official and community are separate evidence sets; only approved current-framework observations on published locations; no trend claims | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts`, `tests/integration/db-read.test.ts` |
| PR-29 | 01 Aggregation | Community shows median categories (two middle categories when even), range, distribution, count, latest date; never decimals | Done | `packages/shared/src/aggregation.ts`, `packages/shared/src/present.ts` | `tests/unit/aggregation.test.ts`, `tests/unit/present-readmodel.test.ts` |
| PR-30 | 01 Aggregation | 365-day inclusive window; older records excluded from summary; official history kept | Done | `packages/shared/src/dates.ts`, `packages/shared/src/read-model.ts`, `packages/shared/src/db.ts` | `tests/unit/dates.test.ts`, `tests/unit/aggregation.test.ts`, `tests/unit/present-readmodel.test.ts`, `tests/integration/db-volume.test.ts` |
| PR-31 | 01 Aggregation | No score when count is zero; counts are contributions, not people; volume labels 1-4, 5-14, 15-29, 30+ | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts` |
| PR-32 | 01 Aggregation | Show official evidence by default for verified sites; user can choose community | Done | `apps/public/src/client/explore.ts`, `apps/public/src/templates/filters.ts`, `packages/shared/src/filtering.ts`, `packages/shared/src/card-view.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/aggregation.test.ts`, `tests/unit/filtering.test.ts`, `tests/unit/card-view.test.ts`, `tests/e2e/filters-integrity.spec.ts` |
| PR-33 | 01 Filtering | Conservative predicate against one evidence set; time band restricts; insufficient data reported; OR within, AND across; facilities use maintained statuses | Done | `apps/public/src/client/explore.ts`, `apps/public/src/templates/filters.ts`, `packages/shared/src/filtering.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/filtering.test.ts`, `tests/e2e/filters-integrity.spec.ts` |
| PR-34 | 01 Filtering | No ranking; stable alphabetical order; diacritic-insensitive search; query never transmitted or stored | Done | `apps/public/src/client/explore.ts`, `apps/public/src/templates/filters.ts`, `packages/shared/src/filtering.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/filtering.test.ts` |
| PR-35 | 01 Filtering | Cap of 250 published locations; refuse further publication with an admin warning | Partial | `packages/shared/src/db.ts` | `tests/integration/db-read.test.ts` |
| PR-36 | 01 Moderation | Reject spam, duplicates, private places, personal data; clear pending message and non-identifying receipt; human alternative if CAPTCHA inaccessible | Partial | `apps/public/src/intake.ts`, `apps/public/src/templates/contribute.ts` | `tests/integration/intake.test.ts`, `tests/e2e/share.spec.ts` |
| PR-37 | 01 Moderation | Corrections never edit live content directly; serious safety/privacy concern leads to temporary unpublish | Partial | `apps/admin/src/store.ts`, `apps/admin/src/pages.ts` | `tests/integration/admin-moderation.test.ts`, `tests/integration/requests.test.ts` |
| PR-38 | 01 Moderation | Cap the queue and disable intake when moderation coverage is absent | Partial | `apps/public/src/intake.ts`, `apps/admin/src/store.ts` | `tests/integration/requests.test.ts`, `tests/integration/admin-moderation.test.ts` |
| PR-39 | 01 Publication | Stale review banner for an official place whose last official visit is over 365 days ago or missing | Done | `packages/shared/src/aggregation.ts`, `apps/public/src/templates/profile.ts` | `tests/unit/aggregation.test.ts`, `tests/integration/routes.test.ts` |
| PR-40 | 01 Publication | Opening hours are not claimed current without dated venue evidence | Done | `apps/public/src/templates/explore.ts` | `tests/integration/routes.test.ts` |

## 02 — Architecture and operations

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| AR-01 | 02 ADR-001 | Workers Static Assets; two Workers from one repo; one D1 per environment; public Worker cannot call admin routes | Partial | `apps/public/wrangler.jsonc`, `apps/admin/wrangler.jsonc`, `apps/public/src/app.ts` | `tests/unit/config-rules.test.ts`, `tests/integration/routes.test.ts` |
| AR-02 | 02 ADR-001 | No cross-origin API calls or browser SQL; same-origin pages and APIs | Done | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/integration/routes.test.ts` |
| AR-03 | 02 ADR-001 | TypeScript through Wrangler/esbuild; no SPA framework, client router or ORM | Done | `scripts/build.mjs`, `package.json` | `tests/unit/dependencies.test.ts` |
| AR-04 | 02 ADR-001 | Optional libraries only leaflet, jose, zod; dev tools as listed | Done | `package.json` | `tests/unit/dependencies.test.ts` |
| AR-05 | 02 Layout | Repository layout as specified | Partial | `README.md` | `tests/unit/traceability.test.ts` |
| AR-06 | 02 Layout | dist is generated and ignored; deterministic build; no inline script; admin assets not in the public bundle | Partial | `scripts/build.mjs`, `.gitignore` | `tests/integration/routes.test.ts` |
| AR-07 | 02 Layout | Server-rendered list and profile pages with normal links; no JavaScript needed to read them | Done | `apps/public/src/templates/explore.ts`, `apps/public/src/templates/profile.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/integration/routes.test.ts` |
| AR-08 | 02 Layout | Map, live search, filters, forms and theme are enhancements; no-JS users get a contact alternative for submission | Partial | `apps/public/src/client/theme.ts`, `apps/public/src/client/menu.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/e2e/menu.spec.ts` |
| AR-09 | 02 Layout | Plain CSS custom properties with light, dark and high-contrast themes | Done | `apps/public/assets/css/styles.css` | `tests/unit/contrast.test.ts`, `tests/e2e/theme-nojs.spec.ts` |
| AR-10 | 02 Config | Strict environment schema; literal true/false flags; no fallback to the request Host; missing write config gives 503; missing auth config gives 503 | Partial | `packages/shared/src/config.ts` | `tests/unit/config.test.ts`, `tests/integration/routes.test.ts` |
| AR-11 | 02 Config | Only whitelisted public config at /api/v1/config; never serialise env | Done | `packages/shared/src/config.ts` | `tests/unit/config.test.ts`, `tests/integration/routes.test.ts` |
| AR-12 | 02 Config | Separate staging/production Workers, D1 ids, keys; preview URLs disabled; no live DB in previews | Done | `scripts/lib/config-rules.ts`, `apps/public/wrangler.jsonc` | `tests/unit/config-rules.test.ts` |
| AR-13 | 02 Config | .dev.vars git-ignored with an example only; no remote=true bindings; test-only mock Turnstile/Access refused in production | Partial | `.dev.vars.example`, `scripts/lib/lint-rules.ts` | `tests/unit/lint-rules.test.ts` |
| AR-14 | 02 Config | Public run_worker_first lists dynamic routes; admin run_worker_first is true; asset routing semantics verified | Done | `apps/public/wrangler.jsonc`, `scripts/lib/config-rules.ts` | `tests/unit/config-rules.test.ts`, `tests/integration/routes.test.ts` |
| AR-15 | 02 Config | Unknown routes 404 with no SPA fallback; GET/HEAD only on pages; 405 with Allow; one trailing-slash 308; POST never redirected | Done | `apps/public/src/app.ts`, `packages/shared/src/http.ts` | `tests/integration/routes.test.ts`, `tests/unit/http.test.ts` |
| AR-16 | 02 Config | Security headers on SSR responses (Worker) and static assets (_headers) | Done | `apps/public/static/_headers`, `packages/shared/src/http.ts` | `tests/integration/routes.test.ts`, `tests/unit/security-headers.test.ts` |
| AR-17 | 02 Reads | Bounded indexed reads, no N+1, shared aggregation for list and profile | Done | `packages/shared/src/db.ts`, `packages/shared/src/aggregation.ts`, `tests/integration/volume.ts` | `tests/integration/db-read.test.ts`, `tests/integration/db-volume.test.ts` |
| AR-18 | 02 Reads | List exposes per-dimension masks and unknown counts, never individual community records or dates | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts`, `tests/integration/routes.test.ts` |
| AR-19 | 02 Reads | SSR list from the same read model; no raw JSON in inline scripts; client fetches the API | Done | `apps/public/src/client/explore.ts`, `apps/public/src/templates/explore.ts`, `packages/shared/src/list-model.ts` | `tests/e2e/explore.spec.ts`, `tests/integration/routes.test.ts`, `tests/unit/list-model.test.ts`, `tests/e2e/filters-integrity.spec.ts`, `tests/integration/db-snapshot-drift.test.ts` |
| AR-20 | 02 Reads | Static caching immutable only if hashed; Cache API for public reads at most 60 seconds; emergency unpublish procedure; an edge cache is now needed for the 250-place ceiling (G-26) | Partial | `apps/public/static/_headers`, `packages/shared/src/ttl-cache.ts`, `apps/public/src/app.ts` | `tests/integration/routes.test.ts`, `tests/unit/ttl-cache.test.ts`, `tests/integration/aggregate-sql.test.ts` |
| AR-21 | 02 Reads | Database unavailable gives a clear 503 with retry and contact; never fake or stale data | Done | `apps/public/src/app.ts` | `tests/integration/routes.test.ts` |
| AR-22 | 02 Resilience | Lazy single-layer map, zoom limit 18, restricted bounds, attribution visible, tile failure never blocks the list | Partial | `apps/public/src/client/map.ts` | `tests/e2e/explore.spec.ts` |
| AR-23 | 02 Reads | Only the theme in localStorage; no persisted drafts or preference analytics; no service worker or offline tiles | Done | `apps/public/src/client/theme.ts` | `tests/e2e/theme-nojs.spec.ts` |
| AR-24 | 02 Resilience | Pilot caps: 50 accepted submissions per day, 10 per key per day, 3 per key per location per day, 100 pending, 16 KiB bodies, list payload 100KB (list payload now 5.4 KB gzip at 250 places; the 3-per-place cap and 16 KiB are exercised end to end, the others by unit test of the shared cap check) | Partial | `packages/shared/src/intake.ts`, `packages/shared/src/list-model.ts` | `tests/integration/intake.test.ts`, `tests/unit/ttl-cache.test.ts`, `tests/integration/db-volume.test.ts` |
| AR-25 | 02 Commands | Root commands dev, build, lint, typecheck, test, integration, e2e, a11y, migrate, seed, check, deploy | Partial | `package.json` | `tests/unit/dependencies.test.ts` |
| AR-26 | 02 Commands | verify-config fails on placeholders, tracked secrets, mixed environments, unsupported flags | Done | `scripts/verify-config.mjs`, `scripts/lib/config-rules.ts` | `tests/unit/config-rules.test.ts`, `tests/unit/lint-rules.test.ts` |
| AR-27 | 02 Commands | Local D1 shared by both Workers on ports 8787/8788; tests use an isolated ephemeral DB | Done | `scripts/db-local.mjs`, `tests/integration/harness.ts` | `tests/integration/schema.test.ts`, `tests/integration/routes.test.ts` |
| AR-28 | 02 Commands | Migrations via documented Wrangler commands; no remote command from generic scripts; CI needs no production credentials | Done | `scripts/db-local.mjs`, `.github/workflows/ci.yml` | `tests/integration/db-local-guards.test.ts` |
| AR-29 | 02 Commands | External calls use timeouts and abort; typed error envelope with request id | Partial | `packages/shared/src/http.ts` | `tests/unit/http.test.ts` |
| AR-30 | 02 Commands | Logs hold only route template, result code, timing and request id; no bodies, emails, JWTs, IPs, queries, keys, notes or stack traces | Partial | `scripts/lib/lint-rules.ts` | `tests/unit/lint-rules.test.ts` |
| AR-31 | 02 Commands | No unnecessary scheduled jobs; weekly moderation and retention tasks run by the maintainer | Todo | — | — |

## 03 — Data and API contracts

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| DA-01 | 03 Intro | Schema applied by Wrangler migrations; constraints tested in the D1 emulator | Done | `migrations/0001_initial.sql` | `tests/integration/schema.test.ts` |
| DA-02 | 03 Intro | ISO dates and UTC timestamps; lower-case UUID v4 from crypto.randomUUID | Done | `packages/shared/src/dates.ts`, `packages/shared/src/validation.ts` | `tests/unit/dates.test.ts`, `tests/unit/validation.test.ts` |
| DA-03 | 03 Intro | Server sets id, status, reviewer, roles, timestamps, version, framework version, source; never mass-assign request bodies | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| DA-04 | 03 Intro | Explicit columns and serializers, no SELECT star on public paths, prepared statements | Done | `packages/shared/src/db.ts`, `scripts/lib/lint-rules.ts` | `tests/unit/lint-rules.test.ts`, `tests/integration/db-read.test.ts` |
| DA-05 | 03 Intro | Text: NFC, trim, code-point length, no control characters; dates by round trip; no coercion to ratings; unknown properties rejected | Done | `packages/shared/src/text.ts`, `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts`, `tests/unit/html-canonical.test.ts` |
| DA-06 | 03 Intro | Escape at the rendering sink | Done | `packages/shared/src/html.ts` | `tests/unit/html-canonical.test.ts`, `tests/integration/routes.test.ts`, `tests/e2e/theme-nojs.spec.ts` |
| DA-07 | 03 Intro | Creating a location also creates the nine facility rows in the same batch | Todo | — | — |
| DA-08 | 03 Intro | In-city bounds check; both coordinates or neither; moderator verifies the real place | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| DA-09 | 03 HTTP | Same-origin JSON APIs; POST/PATCH need JSON content type and exact configured Origin; absent Origin rejected for writes | Done | `apps/public/src/intake.ts` | `tests/integration/intake.test.ts` |
| DA-10 | 03 HTTP | Envelope {data} and {error}; status code semantics 200/201/202/400/401/403/404/405/409/413/415/422/429/503 | Partial | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/integration/routes.test.ts` |
| DA-11 | 03 HTTP | Public errors never contain stack, SQL or raw input | Done | `packages/shared/src/http.ts`, `apps/public/src/app.ts` | `tests/integration/routes.test.ts`, `tests/unit/validation.test.ts` |
| DA-12 | 03 HTTP | Cache-Control no-store for errors, private responses and writes; HEAD for pages | Done | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/integration/routes.test.ts` |
| DA-13 | 03 Public | GET /api/v1/config, framework, locations, locations/:id, locations.geojson with the specified shapes | Done | `apps/public/src/app.ts` | `tests/integration/routes.test.ts` |
| DA-14 | 03 Public | POST contributions, suggestions and corrections endpoints returning 202 pending | Todo | — | — |
| DA-15 | 03 Contribution | Exact key sets, notes and facilities rules, hidden stale-mode values rejected, token up to 2048 characters (validator level) | Done | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| DA-16 | 03 Contribution | Idempotency: client request id; SHA-256 of canonical payload; replay same receipt; mismatch 409; fresh CAPTCHA each attempt | Partial | `packages/shared/src/canonical.ts`, `apps/public/src/intake.ts` | `tests/unit/html-canonical.test.ts`, `tests/integration/intake.test.ts`, `tests/e2e/share.spec.ts` |
| DA-17 | 03 Contribution | Receipt format and no public status endpoint | Done | `packages/shared/src/intake.ts` | `tests/integration/intake.test.ts`, `tests/e2e/share.spec.ts` |
| DA-18 | 03 Read model | List card, Evidence, Band and Dimension shapes exactly as specified | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts`, `tests/integration/routes.test.ts` |
| DA-19 | 03 Read model | Profile shape: facility details, latest 20 official visits plus the qualifying pair, band distributions, review due, last updated | Done | `packages/shared/src/read-model.ts` | `tests/unit/present-readmodel.test.ts`, `tests/integration/db-read.test.ts` |
| DA-20 | 03 Algorithm | Histogram median positions, inclusive window, unknown band only in overall, null counts as unknown | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts` |
| DA-21 | 03 Algorithm | Evidence selection default official when verified and current; explicit source selector | Done | `packages/shared/src/aggregation.ts` | `tests/unit/aggregation.test.ts`, `tests/unit/filtering.test.ts` |
| DA-22 | 03 Algorithm | Conservative universal predicate; known mismatch wins over unknown; facility predicates on maintained facts | Done | `packages/shared/src/filtering.ts` | `tests/unit/filtering.test.ts` |
| DA-23 | 03 Admin | Admin routes: me, queue, decision, locations, facilities, official observations, publication, withdraw, audit, settings, export | Todo | — | — |
| DA-24 | 03 Admin | Compare-and-set on version; stale version gives 409; never last-write-wins | Todo | — | — |
| DA-25 | 03 Admin | Reason code list; private reasons never logged; actor id is the Access subject | Todo | — | — |
| DA-26 | 03 Transactions | D1 batch is the transaction primitive; guarded CAS with operation marker; audit only for the winning mutation | Partial | `migrations/0001_initial.sql` | `tests/integration/schema.test.ts` |
| DA-27 | 03 Transactions | Duplicate detection by normalised name/address or within 100 m; humans decide; no automatic merge | Todo | — | — |
| DA-28 | 03 Transactions | Publication rules (community, official), withdrawal demotion, eligibility invalidation, archive keeps raw records | Todo | — | — |
| DA-29 | 03 Abuse | HMAC rate keys from the trusted IP, global/key/location buckets, atomic conditional insert, 429 Retry-After, purge after 2 days | Todo | — | — |

## 04 — Design and accessibility

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| DS-01 | 04 Direction | Calm civic style: no gradients, shadows, glass, animation, auto-play, modal on arrival; text wordmark when no partner logo (replaced by PD-03: warm ivory/sage/forest; the restraint on motion, auto-play and modals is kept) | Superseded | `apps/public/assets/css/styles.css`, `apps/public/src/templates/layout.ts` | `tests/e2e/theme-nojs.spec.ts` |
| DS-02 | 04 Tokens | Token table for light, dark, high contrast; contrast 4.5 text and 3 UI | Done | `apps/public/assets/css/styles.css` | `tests/unit/contrast.test.ts` |
| DS-03 | 04 Tokens | Rating scale uses outlined segments with printed number and label, never hue alone | Done | `apps/public/src/templates/components.ts`, `apps/public/assets/css/styles.css` | `tests/integration/routes.test.ts`, `tests/accessibility/axe.spec.ts`, `tests/unit/contrast.test.ts` |
| DS-04 | 04 Tokens | Theme selector System, Light, Dark, High contrast; only appearance stored; works with storage blocked | Done | `apps/public/src/client/theme.ts`, `apps/public/assets/js/theme-init.js` | `tests/e2e/theme-nojs.spec.ts` |
| DS-05 | 04 Tokens | prefers-color-scheme, prefers-contrast, forced-colors and reduced-motion respected | Done | `apps/public/assets/css/styles.css` | `tests/e2e/theme-nojs.spec.ts`, `tests/accessibility/axe.spec.ts` |
| DS-06 | 04 Tokens | Self-hosted Atkinson Hyperlegible with swap; no remote fonts | Done | `apps/public/assets/css/styles.css`, `apps/public/assets/fonts/LICENSE-atkinson-hyperlegible-OFL-1.1.txt` | `tests/integration/routes.test.ts` |
| DS-07 | 04 Tokens | Typography, spacing and radii; 3px focus with offset; 48px primary buttons; targets 44px | Partial | `apps/public/assets/css/styles.css` | `tests/e2e/reflow-structure.spec.ts`, `tests/e2e/menu.spec.ts` |
| DS-08 | 04 Layout | Reflow at 320 and 360px; breakpoints 640 and 1024; no horizontal scroll | Done | `apps/public/assets/css/styles.css` | `tests/e2e/reflow-structure.spec.ts`, `tests/e2e/menu.spec.ts` |
| DS-09 | 04 Navigation | Skip link first, wordmark, links, mobile disclosure, footer, one h1, breadcrumb, page title format, header not fixed | Done | `apps/public/src/templates/layout.ts`, `apps/public/src/client/menu.ts` | `tests/e2e/menu.spec.ts`, `tests/e2e/reflow-structure.spec.ts` |
| DS-10 | 04 Explore | Explore page: h1, intro sentence, result count, A-Z order, cards two columns from 1024px, empty states (replaced by PD-06: home is search, a Map/List switch and optional preferences) | Superseded | `apps/public/src/templates/explore.ts` | `tests/integration/routes.test.ts`, `tests/accessibility/axe.spec.ts` |
| DS-11 | 04 Explore | Search input, quick filters, more filters (all dimensions, type, time, source, facilities), Clear filters, live result count (replaced by PD-08: preferences collapsed by default; the filter engine is kept) | Superseded | `apps/public/src/client/explore.ts`, `apps/public/src/templates/filters.ts`, `packages/shared/src/filtering.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/filtering.test.ts` |
| DS-12 | 04 Explore | Card shows name, type, address, source label, sound/light/crowd text and icon, refuge fact, last observed; no implied score; closure notice (replaced by PD-09: essential-only cards; the no-implied-score and closure-notice rules are kept) | Superseded | `apps/public/src/templates/explore.ts` | `tests/integration/routes.test.ts`, `tests/accessibility/axe.spec.ts` |
| DS-13 | 04 Explore | Filter state only in memory (done), preserved across list and map toggles (needs the map); no personal filter query parameters (done) | Done | `apps/public/src/client/explore.ts` | `tests/e2e/explore.spec.ts` |
| DS-14 | 04 Map | Map view: lazy Leaflet, 40/60 split, keyboard-operable, parallel list, attribution, error status and retry (replaced by PD-07: map on the home screen; every map criterion is kept) | Superseded | — | — |
| DS-15 | 04 Profile | Profile: source label, summary, eight sections, official visits, community tables, facilities, disclaimer, stale banner, neutral 404 (replaced by PD-10 to PD-12: description first, detail in expandable sections) | Superseded | `apps/public/src/templates/profile.ts` | `tests/integration/routes.test.ts`, `tests/accessibility/axe.spec.ts`, `tests/e2e/reflow-structure.spec.ts` |
| DS-16 | 04 Profile | Profile actions: Share your experience, Show on map, copy link with fallback (replaced by PD-12: one primary action) | Superseded | — | — |
| DS-17 | 04 Contribute | Share-your-experience page with radio fieldsets, preview, Turnstile, receipt, error summary (replaced by PD-13: short skippable questions) | Superseded | — | — |
| DS-18 | 04 Suggest | Suggest a place and correction pages with preview and receipt | Todo | — | — |
| DS-19 | 04 Supporting | Guide, About, Privacy, Accessibility, Contact, 404; Downloads only for an actual file | Partial | `apps/public/src/templates/pages.ts` | `tests/integration/routes.test.ts`, `tests/accessibility/axe.spec.ts` |
| DS-20 | 04 Admin | Admin UI: queue, review, location and facility editors, official assessment, publication, settings, export | Todo | — | — |
| DS-21 | 04 Accessibility | WCAG 2.2 AA target: lang en-GB, labels, keyboard, focus, reflow, reduced motion, forced colours, tables for distributions, no text in images | Partial | `apps/public/src/templates/layout.ts` | `tests/accessibility/axe.spec.ts`, `tests/e2e/reflow-structure.spec.ts` |
| DS-22 | 04 Accessibility | Native radio and date controls verified in Safari with VoiceOver and Chrome with NVDA | Human | — | — |
| DS-23 | 04 Accessibility | CAPTCHA accessibility fallback and staff-assisted submission | Todo | — | — |
| DS-24 | 04 Accessibility | Co-design testing with sensory-seeking and sensory-avoiding participants, without asking for diagnoses | Human | — | — |
| DS-25 | 04 Direction | Local Lucide SVG icons, decorative with text labels; no stock photography | Done | `packages/shared/src/icons.ts` | `tests/unit/icons.test.ts` |

## 05 — Security, privacy, abuse and moderation

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| SC-01 | 05 Threat model | Public input untrusted; anonymous contributors cannot set approval, source, roles or aggregates | Partial | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| SC-02 | 05 Auth | Access JWT verified with jose: fixed issuer and JWKS, RS256, audience, expiry, 30 second tolerance, exact allowlist email | Todo | — | — |
| SC-03 | 05 Auth | Roles from a server-only allowlist on every request; actor id is the Access subject; no custom sessions or passwords | Todo | — | — |
| SC-04 | 05 Auth | Admin is Worker-first so no asset is served unauthenticated even if Access is misconfigured; fails closed | Partial | `apps/admin/wrangler.jsonc`, `apps/admin/src/worker.ts` | `tests/unit/config-rules.test.ts` |
| SC-05 | 05 Auth | Exact Origin checks on mutating requests; no CORS; no GET mutation | Partial | `apps/public/src/app.ts`, `apps/public/src/intake.ts` | `tests/integration/routes.test.ts`, `tests/integration/intake.test.ts` |
| SC-06 | 05 Intake | Turnstile verification with hostname and action checks, single use, timeout, fail closed | Partial | `apps/public/src/turnstile.ts` | `tests/integration/intake.test.ts` |
| SC-07 | 05 Intake | Flags and Origin first, JSON only, unknown fields rejected, 16 KiB streamed limit, bound SQL values | Partial | `packages/shared/src/validation.ts`, `apps/public/src/intake.ts` | `tests/unit/validation.test.ts`, `tests/integration/intake.test.ts` |
| SC-08 | 05 Intake | Rendering safety: escape values and attributes, no innerHTML or eval, restrictive CSP | Done | `packages/shared/src/html.ts`, `scripts/lib/lint-rules.ts` | `tests/unit/html-canonical.test.ts`, `tests/unit/lint-rules.test.ts`, `tests/e2e/theme-nojs.spec.ts` |
| SC-09 | 05 Intake | Moderate every submission; no auto-publish | Todo | — | — |
| SC-10 | 05 Intake | Rate controls with per-day HMAC keys; global cap and queue pause | Partial | `packages/shared/src/intake.ts` | `tests/integration/intake.test.ts`, `tests/unit/ttl-cache.test.ts` |
| SC-11 | 05 Intake | Raw submissions never exposed through GET errors, exports, bundles, caches or SSR comments | Partial | `packages/shared/src/db.ts` | `tests/integration/routes.test.ts`, `tests/integration/db-read.test.ts` |
| SC-12 | 05 Headers | nosniff, strict-origin-when-cross-origin, Permissions-Policy, X-Frame-Options, specified CSP on every dynamic response | Done | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/integration/routes.test.ts` |
| SC-13 | 05 Headers | Turnstile and MapTiler origins in the CSP only on routes that need them | Partial | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/e2e/explore.spec.ts` |
| SC-14 | 05 Headers | Admin responses no-store and noindex | Todo | — | — |
| SC-15 | 05 Headers | HSTS only where safe, no includeSubDomains or preload; no credentials in query strings | Done | `packages/shared/src/http.ts` | `tests/unit/http.test.ts`, `tests/unit/security-headers.test.ts`, `tests/integration/routes.test.ts` |
| SC-16 | 05 Headers | Local fonts and assets, no CDN scripts except Turnstile; verified in a real browser | Done | `apps/public/src/templates/layout.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/integration/routes.test.ts` |
| SC-17 | 05 Privacy | No accounts, analytics, geolocation, diagnoses or contact data collected; only the theme in localStorage | Done | `apps/public/src/templates/pages.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/unit/dependencies.test.ts` |
| SC-18 | 05 Privacy | Retention schedule, purge runbook, deletion register, provider retention documented | Todo | — | — |
| SC-19 | 05 Privacy | Partner decides controller, lawful basis, notice, ethics and safeguarding before public intake | Gated | `docs/OWNER_GATES.md` | — |
| SC-20 | 05 Operational | Named accounts with MFA, least privilege, protected secrets | Gated | `docs/OWNER_GATES.md` | — |
| SC-21 | 05 Operational | Pinned actions, lockfile and npm ci, secret scan, dependency audit, no production secret in PR workflows | Done | `.github/workflows/ci.yml`, `scripts/lib/lint-rules.ts` | `tests/unit/lint-rules.test.ts`, `tests/unit/dependencies.test.ts` |
| SC-22 | 05 Operational | Audit every privileged mutation in the same batch; audit is immutable in the app | Todo | — | — |
| SC-23 | 05 Operational | Sanitised admin export; full DB export owner-only; backup and restore drill into a separate DB | Todo | — | — |
| SC-24 | 05 Operational | Security incident procedure documented and rehearsed | Todo | — | — |
| SC-25 | 05 Operational | Staging uses fake data and a separate DB | Partial | `scripts/lib/config-rules.ts` | `tests/unit/config-rules.test.ts` |

## 06 — Testing, delivery and handover

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| DL-01 | 06 Plan | Phased plan P0 to P6 with exit criteria; no fixed hour promise | Done-doc | `IMPLEMENTATION_PLAN.md` | — |
| DL-02 | 06 Local | Reproducible setup: npm ci, migrate, seed, dev, check; README with ports and troubleshooting | Done-doc | `README.md`, `.github/workflows/ci.yml` | — |
| DL-03 | 06 Local | Visibly fictional fixtures covering every listed case; fixed test clock; seeding refuses remote and production | Done | `tests/fixtures/index.ts`, `scripts/db-local.mjs` | `tests/integration/db-local-guards.test.ts`, `tests/integration/schema.test.ts`, `tests/unit/aggregation.test.ts` |
| DL-04 | 06 Local | Migration tested from empty (and from a previous schema once one exists) | Partial | `migrations/0001_initial.sql` | `tests/integration/schema.test.ts` |
| DL-05 | 06 Local | Both SQLite-level and D1 runtime tests run | Done | `tests/integration/harness.ts` | `tests/integration/schema.test.ts` |
| DL-06 | 06 Tests | Vitest unit, D1 integration, Playwright on Chromium, Firefox and WebKit, axe on every major state | Done | `vitest.config.ts`, `playwright.config.ts` | `tests/accessibility/axe.spec.ts`, `tests/integration/routes.test.ts` |
| DL-07 | 06 Tests | Coverage at least 85% for shared validation, aggregation and auth logic | Partial | `vitest.config.ts` | `tests/unit/validation.test.ts`, `tests/unit/aggregation.test.ts` |
| DL-08 | 06 CI | PR workflow: pinned actions, npm ci, lint, typecheck, unit, integration, migrate, build, Playwright and axe, audit, secret scan, artifacts | Done | `.github/workflows/ci.yml` | `tests/unit/lint-rules.test.ts` |
| DL-09 | 06 CI | Staging and production deploy workflows: manual, reviewed main, protected environments, smoke tests | Gated | — | — |
| DL-10 | 06 CI | Migrations additive and backward compatible; backup before change; no destructive migration | Todo | — | — |
| DL-11 | 06 CI | Rollback procedure by redeploying a known SHA; schema rollback by forward fix | Todo | — | — |
| DL-12 | 06 CI | Production smoke checks recorded with commit, schema version, URLs, quota status | Gated | — | — |
| DL-13 | 06 Handover | MAINTENANCE.md for a non-developer with annotated screens; under 15 minutes per update; observed run | Todo | — | — |
| DL-14 | 06 Handover | Owner-only backup and restore runbook; restore into a new D1 with verification | Gated | — | — |
| DL-15 | 06 Handover | Sanitised CSV and GeoJSON export for the printed companion | Todo | — | — |
| DL-16 | 06 Handover | Handover check-ins, account and repo transfer, key rotation, backup maintainer | Gated | `docs/OWNER_GATES.md` | — |
| DL-17 | 06 Handover | Release gate: approvals, 10 to 15 verified places or an agreed reduction, no critical defects, tests recorded, real contacts, restore drill, owner authorisation | Gated | `docs/OWNER_GATES.md` | — |
| DL-18 | 06 Handover | Release note with commit, URLs if deployed, flags, schema version, open defects, all test results | Todo | — | — |
| DL-19 | 06 Handover | Privacy and accessibility drafts, data dictionary, known limitations, handover checklist, demo instructions | Partial | `docs/data-dictionary/README.md`, `apps/public/src/templates/pages.ts` | `tests/integration/routes.test.ts` |

## Independent engineering review (1 Dec 2026)

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| SM-001 | Review SM-001 | The evidence a card displays (source and time band) is the evidence the filter evaluated, labelled as such; official and community never blended; regression tests with conflicting official and community observations | Done | `packages/shared/src/card-view.ts`, `apps/public/src/client/explore.ts`, `apps/public/src/templates/explore.ts` | `tests/unit/card-view.test.ts`, `tests/e2e/filters-integrity.spec.ts`, `tests/accessibility/axe.spec.ts` |
| SM-002 | Review SM-002 | SSR and API snapshots are reconciled: no match is reported without a visible card; archival hides a card, publication is reported not invented, changed evidence is detected; tested between requests | Done | `packages/shared/src/list-model.ts`, `apps/public/src/client/explore.ts` | `tests/unit/list-model.test.ts`, `tests/integration/db-snapshot-drift.test.ts`, `tests/e2e/filters-integrity.spec.ts` |
| SM-003 | Review SM-003 | The read model is validated before filtering; if filtering fails the complete SSR list, order, count and visibility are restored; malformed nested payloads and partial rendering failures are tested | Done | `packages/shared/src/list-model.ts`, `apps/public/src/client/explore.ts` | `tests/unit/list-model.test.ts`, `tests/e2e/filters-integrity.spec.ts` |
| SM-004 | Review SM-004 | One security-header policy across HTML, JSON, GeoJSON, redirects, errors and static assets; HSTS verified for local, staging and production configuration (the real edge is verified after the first deployment: docs/OWNER_GATES.md) | Done | `packages/shared/src/http.ts`, `apps/public/src/app.ts`, `apps/public/static/_headers` | `tests/unit/security-headers.test.ts`, `tests/integration/routes.test.ts` |
| SM-005 | Review SM-005 | The 365-day window is applied in the database query; official history preserved separately; synthetic-volume tests; D1 rows and processing overhead measured | Done | `packages/shared/src/db.ts`, `packages/shared/src/read-model.ts`, `scripts/measure-d1.ts` | `tests/integration/db-volume.test.ts`, `tests/integration/db-read.test.ts` |
| SM-UX | Review design refinement | Evaluate collapsing sensory filters by default on mobile; record the deviation and obtain approval before adopting it permanently (broadened by the owner to all viewports: PD-08) | Gated | `spec/07-product-direction-v2.md`, `apps/public/assets/css/styles.css` | — |

## 07 — Product direction v2 (PROPOSED; owner approval of the designs is pending: PD-19)

Source: the owner's Product Direction Change and Instruction precedence, 1 Dec 2026, recorded in [spec/07-product-direction-v2.md](spec/07-product-direction-v2.md). Designs: `npm run preview`. Every design requirement is provisional until validated with neurodivergent contributors (PD-18).

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| PD-01 | 07 Acceptance | A first-time visitor finds a place and understands its sensory environment within seconds, without instruction | Human | — | — |
| PD-02 | 07 Product | Three public actions only (Explore, Understand, Share); one primary action per view | Partial | `apps/public/src/templates/layout.ts` | `tests/e2e/explore.spec.ts`, `tests/e2e/profile.spec.ts`, `tests/e2e/share.spec.ts` |
| PD-03 | 07 Visual | Calm, warm, minimal visual language: ivory, sage, muted forest green, rounded shapes, generous whitespace; no dashboards, decorative motion or competing calls to action | Partial | `apps/public/assets/css/styles.css` | `tests/accessibility/axe.spec.ts`, `tests/e2e/theme-nojs.spec.ts` |
| PD-04 | 07 Visual | Tokens v2 in light, dark and high contrast meet 4.5:1 text and 3:1 UI and graphics, computed from the production stylesheet | Done | `apps/public/assets/css/styles.css` | `tests/unit/contrast.test.ts`, `tests/accessibility/axe.spec.ts` |
| PD-05 | 07 Visual | Photography is deferred for the MVP: no stock, AI-generated or placeholder images, no new storage; the layout can take a photograph later without redesign | Done | `apps/public/src/templates/profile.ts` | `tests/e2e/profile.spec.ts` |
| PD-06 | 07 Home | Home is search, a Map/List switch, optional preferences and concise cards; the map is immediately discoverable; no lengthy marketing homepage | Done | `apps/public/src/templates/explore.ts`, `apps/public/src/client/explore.ts` | `tests/e2e/explore.spec.ts`, `tests/e2e/theme-nojs.spec.ts` |
| PD-07 | 07 Home | Map and list are equally accessible and share filter state; lazy Leaflet, accessible markers, keyboard operation, attribution, tile failure never blocks the list, mock tiles until a key exists | Done | `apps/public/src/client/map.ts`, `apps/public/src/client/explore.ts` | `tests/e2e/explore.spec.ts` |
| PD-08 | 07 Preferences | Sensory preferences collapsed by default on all screen sizes behind an accessible disclosure showing the active choices and a Clear action; seeking and avoiding supported equally; the filter engine is reused | Done | `apps/public/src/templates/filters.ts`, `packages/shared/src/preferences.ts`, `packages/shared/src/filtering.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/filtering.test.ts`, `tests/unit/list-model.test.ts` |
| PD-09 | 07 Card | A card shows the name, type, Sound/Lighting/Crowds in a fixed order, quiet space where known, at most one contextual note from recorded evidence, one evidence line and one action; no numbers; unknown is never shown as absence | Done | `apps/public/src/templates/explore.ts`, `packages/shared/src/card-view.ts`, `packages/shared/src/plain.ts` | `tests/e2e/explore.spec.ts`, `tests/unit/card-view.test.ts`, `tests/unit/plain.test.ts` |
| PD-10 | 07 Profile | A profile leads with a short understandable description and never presents limited observations as guaranteed conditions | Done | `apps/public/src/templates/profile.ts`, `packages/shared/src/plain.ts` | `tests/e2e/profile.spec.ts`, `tests/unit/plain.test.ts` |
| PD-11 | 07 Profile | All eight characteristics as spacious tiles with icons and descriptive words; significant ones also called out | Done | `apps/public/src/templates/profile.ts` | `tests/e2e/profile.spec.ts` |
| PD-12 | 07 Profile | Scores, distributions, history, method and extra facilities in labelled expandable sections; one primary action | Done | `apps/public/src/templates/profile.ts` | `tests/e2e/profile.spec.ts` |
| PD-13 | 07 Share | Quick, optional, welcoming sharing: a compact form of four skippable questions, when and what time of day, optional more details; five-level framework and null-is-not-zero preserved; built but switched off in production until approvals | Done | `apps/public/src/templates/contribute.ts`, `apps/public/src/client/contribute.ts` | `tests/e2e/share.spec.ts`, `tests/integration/intake.test.ts` |
| PD-14 | 07 Language | Descriptive words, not numbers; the verb carries how much is known (assessed, usually, seemed); varies instead of picking a side; unassessed produces no phrase; neutral between seeking and avoiding | Done | `packages/shared/src/plain.ts` | `tests/unit/plain.test.ts` |
| PD-15 | 07 Language | One plain "based on" line keeps official and community evidence visibly separate on cards and profiles | Done | `packages/shared/src/plain.ts`, `packages/shared/src/card-view.ts` | `tests/unit/plain.test.ts`, `tests/unit/card-view.test.ts` |
| PD-16 | 07 Retained | Backend architecture, database, security controls, moderation, validation, rating algorithms and the automated tests are retained; interface complexity does not follow backend complexity | Done-doc | `spec/07-product-direction-v2.md`, `DECISIONS.md` | — |
| PD-17 | 07 Retained | Administrative functionality is separate from the public experience | Done | `apps/public/src/app.ts` | `tests/integration/routes.test.ts` |
| PD-18 | 07 Validation | Design choices validated with neurodivergent contributors before being treated as final | Human | — | — |
| PD-19 | 07 Process | The owner approved the v2 direction in principle (1 Dec 2026), with refinements and subject to co-design; the collapsed-preferences deviation is approved | Done-doc | `DECISIONS.md`, `spec/07-product-direction-v2.md` | — |
| PD-20 | 07 Enhancement | The Map/List switch and the preferences disclosure are progressive enhancements: without JavaScript the full list and all content remain readable | Done | `apps/public/src/client/explore.ts`, `apps/public/src/client/contribute.ts` | `tests/e2e/theme-nojs.spec.ts`, `tests/e2e/share.spec.ts` |
| PD-21 | 07 Weather | Weather is required when the assessed visit was outdoors or partly outdoors, declared by the assessor for that visit, not decided by the place category; indoor visits do not require it | Done | `packages/shared/src/validation.ts` | `tests/unit/validation.test.ts` |
| PD-22 | 07 Technical | A lightweight list read model separate from the detailed profile, with filtering accuracy and official/community separation preserved; list payload within budget | Done | `packages/shared/src/list-model.ts`, `apps/public/src/app.ts` | `tests/unit/list-model.test.ts`, `tests/integration/db-volume.test.ts`, `tests/integration/routes.test.ts` |
| PD-23 | 07 Technical | A public read cache of at most 60 seconds that never holds an error, pending, rejected or private data, with the browser cache policy unchanged | Done | `packages/shared/src/ttl-cache.ts`, `apps/public/src/app.ts` | `tests/unit/ttl-cache.test.ts`, `tests/integration/intake.test.ts` |
| PD-24 | 07 Sharing | The public contribution endpoint fails closed: flag, exact Origin, JSON only, 16 KiB, strict validation that never echoes input, idempotency, caps, pause, verification; stores pending only; flags stay off in committed configuration | Done | `apps/public/src/intake.ts`, `apps/public/src/turnstile.ts`, `packages/shared/src/intake.ts` | `tests/integration/intake.test.ts`, `tests/unit/ttl-cache.test.ts` |

## OWNER_SETUP.md — external provisioning and decisions

| ID | Source | Requirement | Status | Implementation | Tests |
|---|---|---|---|---|---|
| OS-01 | OWNER A | Cloudflare account (organisation-owned, MFA) and workers.dev subdomain | Gated | `docs/OWNER_GATES.md` | — |
| OS-02 | OWNER A | D1 databases for production and staging; ids recorded | Gated | `docs/OWNER_GATES.md` | — |
| OS-03 | OWNER A | Cloudflare Access on the admin Worker only, named moderators, separate staging app, authorised and unauthorised test | Gated | `docs/OWNER_GATES.md` | — |
| OS-04 | OWNER A | Turnstile widgets for production and staging hostnames | Gated | `docs/OWNER_GATES.md` | — |
| OS-05 | OWNER A | Deployment path: owner runs wrangler login or supplies a scoped token in a protected environment | Gated | `docs/OWNER_GATES.md` | — |
| OS-06 | OWNER A | Confirm free-tier limits, Access eligibility, no automatic paid upgrades; record monthly usage | Gated | `docs/OWNER_GATES.md` | — |
| OS-07 | OWNER B | MapTiler free account, terms check, origin-restricted keys, no geocoding or tile proxying | Gated | `docs/OWNER_GATES.md` | — |
| OS-08 | OWNER C | Approve revised scope; pilot city, time zone, bounds; charity name, logo and contacts | Gated | `docs/OWNER_GATES.md` | — |
| OS-09 | OWNER C | Ethics, safeguarding, data controller, retention, processors; named moderators and cadence | Gated | `docs/OWNER_GATES.md` | — |
| OS-10 | OWNER C | Co-design validation of rubric, anchors and icons with at least two neurodivergent contributors; pilot venues and assessors | Human | `docs/OWNER_GATES.md` | — |
| OS-11 | OWNER C | Whether community-only venues may appear before formal assessment (default off) | Gated | `docs/OWNER_GATES.md` | — |
| OS-12 | OWNER C | Production release approval and post-project ownership | Gated | `docs/OWNER_GATES.md` | — |
| OS-13 | OWNER D | Owner supplies identifiers only (never secrets); agent documents every missing item and continues with fixtures | Done-doc | `BLOCKERS.md`, `docs/OWNER_GATES.md` | — |
| OS-14 | OWNER E | Owner checkpoints before development, staging, production and at handover | Gated | `docs/OWNER_GATES.md` | — |
