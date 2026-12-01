# Implementation plan

Authoritative baseline: `spec/` and `contracts/` (imported unmodified in the first commit). Live tracking: [PROGRESS](PROGRESS.md) · [REQUIREMENTS_TRACEABILITY](REQUIREMENTS_TRACEABILITY.md) · [TEST_RESULTS](TEST_RESULTS.md) · [DECISIONS](DECISIONS.md) · [BLOCKERS](BLOCKERS.md). Findings and spec gaps: [docs/plan/GAP_LOG.md](docs/plan/GAP_LOG.md). Owner-only actions: [docs/OWNER_GATES.md](docs/OWNER_GATES.md). Phases follow `AGENTS.md`; no dates are promised, only exit criteria.

## Ways of working

- **Commits and branches.** Small, logically grouped commits on a feature branch, one PR per phase or sub-phase, merged into protected `main` with a **merge commit** by the owner (the agent does not merge new PRs unless told to; see DECISIONS DEC-020). `main` requires a pull request and a passing `check`. No force-push (one owner-approved exception is recorded in ADR-0004). Stacked PRs are retargeted to `main` before merging.
- **Definition of done.** A requirement is marked `Done` only when an automated test that covers it exists, has run and passed; `tests/unit/traceability.test.ts` enforces that every `Done` row cites a real test file. Partly built work is `Partial`; people-only checks are `Human`; provider and owner actions are `Gated`.
- **Phase report.** At the end of each phase: what was implemented; what was tested and the actual results; outstanding issues and technical debt; deviations from the specification; decisions needed from the owner; screenshots where there is an interface. Reports live in `docs/reports/`, screenshots in `docs/screenshots/` (regenerate with `npm run docs:screenshots`).
- **Independence.** External accounts never stop development: local D1, fictional "Example City" data and test doubles are used until production resources exist. Production deployment, any cost, and any credential in the repository are never done without explicit owner approval.
- **Evidence.** Fictional data only. No real venue names, no live keys, no remote D1 commands in any test script. Never claim WCAG conformance before an independent audit; human assistive-technology checks stay `Human` until a person does them.

## Technical approach (summary)

| Concern | Approach |
|---|---|
| Runtime / tooling | Node 24 LTS, npm workspaces (`apps/public`, `apps/admin`, `packages/shared`), TypeScript 7.0.2 strict, esbuild for client bundles, Wrangler 4.169.1, exact-pinned versions, lockfile, `npm ci --ignore-scripts` |
| Shared logic | Pure, runtime-agnostic TS in `packages/shared/src`: validation (zod 4 strict), dates (city time zone, injectable clock), framework, aggregation, filtering, html (auto-escaping), http, db (explicit columns), read-model, present, config, icons |
| Public Worker | Method/path router; SSR list and profile; JSON API; security headers on every response; read-only on missing config; fail-closed 503 |
| Admin Worker | Access JWT verification (`jose`) + allowlist + per-route roles before assets and APIs (`run_worker_first: true`) — scaffold until P4 |
| Database | `migrations/0001_initial.sql` is byte-identical to `contracts/001_initial.sql` (tested). Writes use D1 `batch()` with compare-and-set; audit rows only for the winning mutation |
| Client | Vanilla TS enhancements only (theme, menu, filters, map). Pages work without JS |
| Testing | Vitest unit with a coverage floor; D1 integration via `getPlatformProxy`; route tests against a real `wrangler dev`; Playwright (Chromium, Firefox, WebKit) with axe; explicit assertions, no sleeps |

## Phases and status (as of 1 Dec 2026)

| Phase | Scope | Status | Delivered in |
|---|---|---|---|
| P0 | Inspect, plan, gap log, owner gates, ADRs | ✅ Done | PR #1 |
| P1 | Baseline, local DB, shared core, fixtures, tooling, CI | ✅ Done | PR #2 |
| P2a | Public Worker: SSR list/profile/static pages, JSON API, design system | ✅ Done | PR #3 |
| P2b | Playwright + axe on three engines | ✅ Done | PR #4 |
| P2c-1 | Mobile navigation menu (owner request) | ✅ Done | PR #5 |
| P2c-2 | Project tracking documents and enforced traceability | ✅ Built, CI green; PR #6 open, awaiting owner merge | PR #6 |
| P2c-3 | Client search and filters with live count (DS-11, DS-13, PR-32..34) | ✅ Built, tested; PR #7 open | PR #7 |
| P2d-1 | Independent review findings SM-001 to SM-005: card evidence, snapshot reconciliation, failure recovery, header policy, windowed reads | ✅ Built, tested locally; branch `fix/review-sm-001-005` | — |
| P2d-2 | Product Direction v2: conflicts resolved, spec/07, ADR-0006, mobile and desktop design prototypes, plain-language rules | ✅ Built; **awaiting your approval (B-15)** | — |
| P2d-3 | Frontend to the approved direction: home, cards, preferences, profile, tokens v2, the map, sharing, the lightweight list model and the 60-second cache | ✅ Built, tested locally; PR open for the owner | PR #11 |
| P2c-4 | The map as the homepage view: lazy Leaflet, list parity, accessible markers, keyboard, attribution, tile failure, placeholder tiles until a key exists (PD-07, AR-22) | ✅ Built with P2d-3 | PR #11 |
| P2c-5 | Performance measurement and budgets (T-O04), profile actions (DS-16) | ⏳ | — |
| P3 | Public intake: contribution, suggestion, correction; Turnstile (test double); idempotency; abuse caps; pause | ◐ Contribution endpoint and form built (flags off in production); suggestion and correction not yet | PR #11 |
| P4 | Admin: Access JWT, roles, queue, moderation, official assessment and publication, audit, export | ⏳ | — |
| P5 | Aggregation at scale, caching, retention/purge, backup and restore drill, resilience, migration 0002 if needed | ⏳ | — |
| P6 | Full QA, manual OWASP-style review, `MAINTENANCE.md`, privacy/accessibility drafts with real contacts, release note, handover | ⏳ (needs owner and humans) | — |

Exit criteria per phase are the acceptance IDs in `spec/06` (tracked as `T-*` rows in the traceability matrix). Admin and intake work is not blocked by missing accounts: it uses test doubles that production refuses.
