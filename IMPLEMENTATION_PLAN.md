# Implementation plan

Authoritative baseline: `spec/` and `contracts/` (imported unmodified in the first commit). Deviations: `docs/decisions/ADR-*.md`. Findings and open questions: [GAP_LOG](GAP_LOG.md). Things only the owner can do: [OWNER_GATES](../OWNER_GATES.md). Phases follow `AGENTS.md`; no dates are promised (GAP G-17), only exit criteria.

## Ways of working

- **Branches and PRs.** One feature branch per phase (some phases split further). PRs are stacked: each targets the previous phase branch, so diffs stay reviewable. The agent never merges and never force-pushes. `main` is protected (changes only by PR) and *the owner's merge is the approval gate* (ADR-0004, amended 1 Dec: the repository is public). Merge stacked PRs in order using "Create a merge commit" so later PRs retarget cleanly.
- **Evidence.** A phase report in `docs/reports/Pn.md` lists what was built, commands run and their real results, and what was *not* done. Nothing is marked tested unless the command was executed; human assistive-technology checks are listed as not done until a person does them.
- **Fictional data only.** Fixtures are labelled "Example City"/"Fictional …". No real venue names, no live keys, no remote D1 commands in any test script.
- **Fail closed.** Missing write/admin config → 503 for those routes; public browse keeps working read-only.

## Technical approach (summary)

| Concern | Approach |
|---|---|
| Runtime / tooling | Node 24 LTS, npm workspaces (`apps/public`, `apps/admin`, `packages/shared`), TypeScript 7.0.2 strict, esbuild for client bundles, Wrangler 4.169.1, exact-pinned versions, `package-lock.json`, `npm ci` |
| Shared logic | Pure, runtime-agnostic TS in `packages/shared/src`: `validation` (zod 4 `.strict()` + Unicode/control-char/date normalisation), `dates` (city-tz via `Intl.DateTimeFormat` parts, injectable clock), `framework`, `aggregation` (histogram medians, masks), `filtering` (mask predicate), `html` (auto-escaping tagged template), `http` (envelopes, headers, bounded body), `db` (prepared statements, named columns, CAS batches) |
| Public Worker | Method/path router; SSR list and profile; API `/api/v1/*`; security headers on every response; read-only on missing config; Cache API ≤ 60 s for public reads only |
| Admin Worker | Access JWT verification (`jose`, fixed issuer/JWKS, RS256, AUD, 30 s tolerance) + allowlist + per-route role check **before** assets and APIs (`run_worker_first: true`) |
| Database | `migrations/0001_initial.sql` = `contracts/001_initial.sql` (CI asserts byte-identical). Writes use D1 `batch()` with compare-and-set on `version` + `last_operation_id`; audit rows only for the winning mutation |
| Client | Vanilla TS enhancements only (filters, map, forms, theme). Pages readable and navigable without JS. Leaflet lazy-loaded on explicit map use |
| Testing | Vitest unit (shared logic); DB integration via Wrangler `getPlatformProxy` (real D1 emulation, ephemeral); route-level via spawned `wrangler dev --local`; Playwright (Chromium, Firefox, WebKit) + axe; explicit assertions, no sleeps |

## Phases

### P0 — Inspect, plan, gap log *(this PR)*
Repo inspection (none existed; created private `MDPorsch/sensory-map`), full spec read, verified facts V-01…V-05, gap log, owner gates, ADR-0001…0004.
**Exit:** docs reviewed by owner; no blocker to P1.

### P1 — Baseline, local database, shared core, fixtures
- Workspace scaffolding, strict TS, `lint`/`typecheck`/`test`/`check`, `.node-version`, `.editorconfig`, `.dev.vars.example`, `verify-config`.
- `migrations/0001_initial.sql` + `db:migrate:local` / `db:seed:local` (script refuses remote and production).
- Shared modules with unit tests: framework, dates, validation, aggregation, filtering, html escaping.
- Fictional fixtures: 5–15 locations covering every case listed in spec 06 (draft/archived, official pair, community partial/unknown, extreme conflict, stale, closed, pending suggestion/correction, no-data, all facility variants), generated against a fixed test clock.
- CI workflow (SHA-pinned actions, no secrets on PRs).
- **Exit tests:** D01, D02, D03, D04, D05, D06, D07 (pure-logic part), D08 (ordering/search/stale), schema integration (V-01 re-run, G-05 findings), `npm run check` green in CI.

### P2 — Accessible public read experience *(deliverable even if community scope is never approved)*
- Public Worker: SSR `/`, `/map`, `/locations/:id`, `/guide`, `/about`, `/privacy`, `/accessibility`, `/contact`, 404; `/api/v1/{config,framework,locations,locations/:id,locations.geojson}`; headers/CSP; cache; read-only mode; DB-down 503.
- Design system (tokens, light/dark/high-contrast/forced-colors, reduced motion), vendored Atkinson font and Lucide icons with licences.
- Client enhancements: filters with live count, theme control, lazy Leaflet map with list parity, copy-link fallback.
- **Exit tests:** U01 (no-JS list/profile; map failure leaves list), U04, X01 (axe on every public route/state), X02 (keyboard, automated parts), A10 (public JSON/SSR/GeoJSON contain no private data), O02 (degraded states), O04 (measured, with settings recorded).

### P3 — Submission flows and validation
- Public intake: contribution (quick/detailed, preview), suggestion, correction; Turnstile server verification (test double in harness only); origin/MIME/size checks; request-id idempotency; atomic caps, pause, queue ceiling; HMAC rate keys; opportunistic counter purge (G-07).
- **Exit tests:** D01/D02 over HTTP, A03, A04, A05, A06, A09 (flags/pause cannot be bypassed), U02.

### P4 — Admin auth, moderation, official assessment
- Admin Worker with Access JWT middleware; roles; queue, review, decisions, location/facility editing, official observations, publication (qualifying pair rules), withdrawal, audit, settings/pause, sanitised export.
- **Exit tests:** A01, A02, A07, A08, A09, A10 (admin), U03, X01/X02 for admin.

### P5 — Aggregation at scale, backup, privacy, resilience
- Read-model performance and caching verification, emergency unpublish drill, additive migration `0002` if approved (deletion register, retention support; ADR), retention/purge scripts, backup/export/restore drill into an isolated DB, configuration verifier hardening.
- **Exit tests:** O01, O02, O03, O04, remaining A-series under load-free parallel tests.

### P6 — QA, staging, handover
- Full browser matrix, Lighthouse, manual OWASP-style checklist, `MAINTENANCE.md` for a non-developer, privacy/accessibility drafts (real contacts supplied by owner), data dictionary, release note (commit, schema version, flags, open defects, every test result), demo instructions, handover checklist.
- Staging deployment and human testing are **owner-gated** (B-series, C).
- **Exit:** every item under "Release gate" in `spec/06` is either met with evidence or listed as an open gate. No fake success.

## Traceability

Each test file header lists the acceptance IDs it covers; `docs/reports/Pn.md` maps IDs → command → real result. IDs X03, X04 (screen reader, real devices) are human-only and are reported as *not done* until a person runs them.
