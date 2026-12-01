# Decisions

A dated log of decisions with the reason and who made them. Longer technical decisions are ADRs in [docs/decisions/](docs/decisions/). Smaller findings and spec gaps, with their decisions, are in [docs/plan/GAP_LOG.md](docs/plan/GAP_LOG.md). Anything the package fixed in advance is not repeated here; deviations from the package are listed under **Deviations**.

## Owner decisions

| ID | Date | Decision | Notes |
|---|---|---|---|
| DEC-010 | 1 Dec 2026 | Make the repository public so branch protection and free security features are available | Done as a **new** repository `MDPorsch/community-sensory-map` after an audit (ADR-0004 amendment) |
| DEC-011 | 1 Dec 2026 | Approve rewriting history on the unmerged branches to remove one private detail before publishing | A one-time exception to "no force push". It did not fully scrub GitHub (old SHAs stay reachable), so a new repo was used instead |
| DEC-012 | 1 Dec 2026 | Build the mobile navigation menu | Implemented and merged (PR #5); closes G-23 |
| DEC-013 | 1 Dec 2026 | Merge the open PRs using "Create a merge commit" | Agent merged PRs #1–#5 in order, retargeting each stacked PR to `main` first |
| DEC-014 | 1 Dec 2026 | Do **not** hide rare time-of-day bands (G-22) | Spec default kept: every band is shown and evaluated. Regression-tested. The partner's privacy review may revisit |
| DEC-015 | 1 Dec 2026 | Maintain six tracking documents, track every requirement with tests, incremental commits, a six-point report per phase, continue independently, never deploy or spend | This set of documents; enforced by `tests/unit/traceability.test.ts` |

## Working agreements

| ID | Date | Agreement | Basis |
|---|---|---|---|
| DEC-020 | 1 Dec 2026 | **Not adopted.** The agent does **not** merge new PRs on its own. The owner's "Create a merge commit" covered PRs #1–#5 only. When the agent tried to merge PR #6 the permission system blocked it, correctly: there is no standing instruction. New PRs stay open with green CI until the owner merges them or says explicitly that the agent may | Owner instruction of 1 Dec covered five named PRs; a block on PR #6 |
| DEC-021 | 1 Dec 2026 | A requirement is `Done` only with a cited, existing automated test (checked by a test); partly built work stays `Partial`; people-only checks stay `Human`; provider/owner actions stay `Gated` | DEC-015 |

## Architecture decisions (ADRs)

| ID | Date | Decision | Link |
|---|---|---|---|
| DEC-001 | 30 Nov 2026 | Node 24 LTS (Node 26 is also LTS but the mandate names 22/24) | [ADR-0001](docs/decisions/ADR-0001-node-24-lts.md) |
| DEC-002 | 30 Nov 2026 | Integration tests use Wrangler's `getPlatformProxy` and a spawned `wrangler dev`, not the alpha vitest pool | [ADR-0002](docs/decisions/ADR-0002-integration-test-harness.md) |
| DEC-003 | 30 Nov 2026 | TypeScript 7.0.2 and a project-specific lint script instead of ESLint | [ADR-0003](docs/decisions/ADR-0003-lint-and-typescript.md) |
| DEC-004 | 30 Nov 2026, amended 1 Dec | Repository ownership, visibility, approval gates and commit identity | [ADR-0004](docs/decisions/ADR-0004-repository-and-approval-gates.md) |
| DEC-005 | 30 Nov 2026 | Two extra dev dependencies (`@vitest/coverage-v8`, `@types/node`); Workers types are generated, not installed | [ADR-0005](docs/decisions/ADR-0005-extra-dev-dependencies.md) |

## Design and implementation decisions (from the gap log)

| ID | Decision | Gap |
|---|---|---|
| DEC-030 | The runtime validator is the real gate for rating types; the schema's type checks accept numeric text (verified) | G-05 |
| DEC-031 | Partner reference and exception reason are stored as JSON in `official_approval_note`; schema unchanged | G-06 |
| DEC-032 | Rate counters are purged inside the intake batch; retention purges are a documented maintainer runbook, not a cron | G-07 |
| DEC-033 | Evidence-volume labels use the single evidence set's observation count | G-08 |
| DEC-034 | Official visits order: date descending, time band, id; the qualifying pair is always shown | G-10 |
| DEC-035 | Idempotency hash is SHA-256 of the key-sorted canonical payload plus endpoint and location, excluding request id and token | G-11 |
| DEC-036 | A tiny same-origin `theme-init.js` avoids a flash of the wrong theme without inline script | G-14 |
| DEC-037 | Unknown paths reach the Worker (neutral 404, full headers); static assets use `_headers`; trailing slashes get one 308 | G-15 |
| DEC-038 | Official source notes are required when a rating is present and is smell, exit/refuge, or 4 or 5; null needs no note | G-19 |
| DEC-039 | Quick contributions reject weather and unusual-conditions fields (hidden-value rule) | G-21 |
| DEC-041 | Filtering enhances the server-rendered list instead of re-rendering it: the client fetches the read model, runs the shared filter rules and only shows, hides and reorders existing cards with DOM APIs; state lives in memory (no URL, no storage, no requests while filtering) | PR-32..34, DS-13 |
| DEC-042 | When the developer's Mac screen is locked, WebKit is verified by CI only; Chromium and Firefox are run locally | G-25 |
| DEC-040 | Safari ignores `min-height` on native selects: 24px minimum there, 44px elsewhere; tests follow each browser's real keyboard convention | G-24 |

## Deviations from the package

| Where | Deviation | Why | Record |
|---|---|---|---|
| Tooling | No ESLint; TypeScript 7; no `@cloudflare/workers-types` | Compatibility and fewer dependencies | ADR-0003, ADR-0005 |
| Test harness | `getPlatformProxy` and spawned `wrangler dev` instead of a Miniflare/vitest pool | Alpha/beta APIs | ADR-0002 |
| Repo | Public repository under a different name than first created; one force-push on unmerged branches (owner-approved) | Owner request; protection and a clean public history | ADR-0004, DEC-010, DEC-011 |
| Static assets | Short caching, not content-hashed filenames | Simplicity; spec allows short cache when not hashed | AR-20 |
