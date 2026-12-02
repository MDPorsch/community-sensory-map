# Decisions

A dated log of decisions with the reason and who made them. Longer technical decisions are ADRs in [docs/decisions/](docs/decisions/). Smaller findings and spec gaps, with their decisions, are in [docs/plan/GAP_LOG.md](docs/plan/GAP_LOG.md). Anything the package fixed in advance is not repeated here; deviations from the package are listed under **Deviations**.

## Owner decisions

| ID | Date | Decision | Notes |
|---|---|---|---|
| DEC-010 | 1 Dec 2026 | Make the repository public so branch protection and free security features are available | Done as a **new** repository `MDPorsch/community-sensory-map` after an audit (ADR-0004 amendment) |
| DEC-011 | 1 Dec 2026 | Approve rewriting history on the unmerged branches to remove one private detail before publishing | A one-time exception to "no force push". It did not fully scrub GitHub (old SHAs stay reachable), so a new repo was used instead |
| DEC-012 | 1 Dec 2026 | Build the mobile navigation menu | Implemented and merged (PR #5); closes G-23 |
| DEC-013 | 1 Dec 2026 | Merge the open PRs using "Create a merge commit" | Agent merged PRs #1–#5 in order, retargeting each stacked PR to `main` first. Repeated later the same day for #6–#9 after the owner replied "create a merge commit" to a message listing those four PRs; merged #6, #7, #8, #9 in order (`dd34374`, `24ab31f`, `9ddf59c`, `3bc6172`), each retargeted to `main` with green CI |
| DEC-014 | 1 Dec 2026 | Do **not** hide rare time-of-day bands (G-22) | Spec default kept: every band is shown and evaluated. Regression-tested. The partner's privacy review may revisit |
| DEC-016 | 1 Dec 2026 | Product Direction Change: the public product is simpler, calmer and map-first; it supersedes conflicting public-facing design and UX instructions. Backend, security, data integrity, validation, algorithms and tests are retained | [spec/07](spec/07-product-direction-v2.md), [ADR-0006](docs/decisions/ADR-0006-product-direction-v2.md) |
| DEC-017 | 1 Dec 2026 | Order of work: resolve the applicable technical findings, update the specifications, redesign, present mobile and desktop designs for approval, then continue development. **The map (P2c-4) waits for design approval** | Owner's precedence instruction; ADR-0006 |
| DEC-018 | 1 Dec 2026 | **Approved:** sensory preferences collapsed by default on every screen size (the review suggested mobile only). Deviation from spec/04 | Owner decisions of 1 Dec, spec/07 |
| DEC-019 | 1 Dec 2026 | Product Direction v2 **approved in principle** with refinements: map as the central experience; fixed Sound/Lighting/Crowds card order; one evidence line; plain literal wording (provisional); photography deferred; sharing built but off in production; weather by assessed environment; lightweight list model, a 60-second public cache and query optimisation; implementation of the frontend and map authorised. Merging stays with the owner; deliver one interactive preview, not more design documents | Owner decisions of 1 Dec, spec/07 |
| DEC-015 | 1 Dec 2026 | Maintain six tracking documents, track every requirement with tests, incremental commits, a six-point report per phase, continue independently, never deploy or spend | This set of documents; enforced by `tests/unit/traceability.test.ts` |

## Working agreements

| ID | Date | Agreement | Basis |
|---|---|---|---|
| DEC-020 | 1 Dec 2026 | **Not adopted.** The agent does **not** merge new PRs on its own. Each "Create a merge commit" has covered the PRs listed when it was given (#1–#5, then #6–#9). When the agent tried to merge PR #6 before the second instruction the permission system blocked it, correctly: there is no standing instruction. New PRs stay open with green CI until the owner merges them or says explicitly that the agent may | Two owner instructions, each covering the PRs then open; a block on PR #6 in between |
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

## Technical decisions from the engineering review (SM-001 to SM-005)

| ID | Decision | Finding |
|---|---|---|
| DEC-043 | A card's text is a pure function of the card and the evidence choice (`card-view.ts`); the server renders the default, the browser recomputes the same view when the source or time of day changes. The line that says so starts "Showing ..." and is set apart | SM-001 |
| DEC-044 | The page and the API are reconciled, not trusted: a per-card fingerprint (`data-rev`, FNV-1a, not a security hash) detects change; a place missing from the API is hidden, a new place is never invented client-side (the visitor is told to refresh); fresh data is what gets evaluated and shown. No automatic reload, so the visitor's choices are never lost | SM-002 |
| DEC-045 | Everything that can fail runs before the page is touched; the one step that touches it is wrapped; any failure restores the captured server render (order, text, count, visibility), resets and disables the form and says so. Validation is structural and by invariants (counts add up, masks match distributions), hand-written to keep the browser bundle small | SM-003 |
| DEC-046 | Baseline headers and HSTS are enforced at one exit point (`withBaselineHeaders`) and HSTS follows `APP_ENV` alone (staging and production only, `max-age` only, never includeSubDomains or preload); static assets carry the same value through `_headers`, which browsers ignore over plain HTTP. The real edge is verified after the first deployment (docs/OWNER_GATES.md) | SM-004 |
| DEC-047 | The window is applied in SQL and the list join is driven from `locations` (`CROSS JOIN`) because the default plan read every approved row (measured: 1.5x better than nothing; driven from locations: 3x to 9x). The query plan, the row budget and independence from old history are pinned by tests. "Last observed" stays all-time through two `MAX()` seeks per place. Official history is read separately (newest 20, the qualifying pair, an exact count, the newest date) | SM-005 |
| DEC-048 | `npm run measure:d1` reports rows read, bytes and processing before and after at three volumes. Windowing is necessary but not sufficient at the 250-place ceiling: G-26 and G-27 are carried into the design phase | SM-005 |
| DEC-050 | The lightweight list model (`list-model.ts`) sends only which values were recorded per characteristic (a bitmask), overall and per time of day, per evidence set, plus facts the card and filters need; about 0.67 KB a place, 5.4 KB gzip for 250 places. The filter engine and the plain-language wording work from those masks alone, so the server, the browser and the wire agree exactly (proved by equivalence tests over every fixture place, source, time and filter) | Owner decision 8 |
| DEC-051 | The wording is derived from the recorded value range, never from scores or medians: a range spanning bands is described as varying. More conservative than a median and identical on both sides of the wire | Owner decision 4 |
| DEC-052 | A 60-second in-isolate cache of the public list read model, keyed by the city-local date, never holding an error, pending, rejected or private data; the page and the API share one read (which also narrows SM-002). A moderation change shows within 60 seconds (immediately in the isolate that handled it); other isolates expire on their own. Browser caching is unchanged. Whether the Workers Cache API is effective on `workers.dev` is unverified, so it is not relied on | Owner decision 8 |
| DEC-053 | The compact sharing form was chosen over one-question-at-a-time (comparison in spec/07); co-design may reverse it. The preview step in spec 01 is dropped to avoid an unnecessary step | Owner decision 7 |
| DEC-054 | Public intake is built (P3 subset): exact-Origin, JSON-only, 16 KiB, strict validation that never echoes input, idempotency, caps, pause, Turnstile verification, pending-only storage. Turnstile has a **local-only test double** that production and staging refuse (they need a real secret). `ENABLE_CONTRIBUTIONS` stays `"false"` in committed configuration; previews and tests switch it on for their own throw-away server only | Owner decision 7 |
| DEC-055 | The placeholder map exists only in `local` and `test`; staging and production show no map until a MapTiler key exists (an invented map must never be shown to real users). Real tiles load only with a key, add the MapTiler origin to the CSP on that route only, and fail gracefully | Owner decision 1 |
| DEC-056 | Weather follows the assessed environment (`indoor`, `part_outdoor`, `outdoor`) declared by the assessor, not the place category | Owner decision 9 |
| DEC-057 | The admin Worker verifies the Cloudflare Access token itself (issuer, audience, RS256, expiry, subject, email on a server-side allowlist, 30 s tolerance), serves every asset behind that check, requires the exact admin Origin on every mutation and never changes state on GET. The test-only sign-in (a locally generated key and a cookie) exists only in `local` and `test`; configuration refuses it anywhere else | spec 05; `tests/integration/admin-auth.test.ts` |
| DEC-058 | Every staff change is one D1 batch: a compare-and-set on the version the person saw, a fresh operation id, and an audit row written only for the winner. Losing a race is a plain 409, never a silent overwrite and never a second audit row | spec 03; `tests/integration/admin-moderation.test.ts` |
| DEC-059 | The public list cache is keyed by the newest audit id (one primary-key read per request), so a staff change shows on the very next request in every isolate without the admin Worker reaching into public memory; the 60 seconds only bounds what is not logged | G-26; `tests/unit/ttl-cache.test.ts` |
| DEC-060 | Official verification: two approved official assessments for the place, different days and different times of day, current framework, neither carried out by the person publishing, the partner's approval and reference recorded, a stated exception where a characteristic was never rated, all re-checked in SQL at write time. Withdrawing one of the two, or moving or retyping an official place, sends it back to draft in the same transaction | spec 01, 03 |
| DEC-061 | A correction is "dealt with" or "declined" by a reviewer and never edits the place by itself; a suggestion becomes a draft place only if it is still pending (no orphan on a race) or is marked as an existing place | PR-37 |
| DEC-062 | The staff interface is server-rendered pages plus one small script that sends forms to the JSON API. It needs JavaScript (it says so); the public site still works without it | owner brief: lightweight protected admin |
| DEC-063 | The list read model is counted inside D1 and the Worker merges a few hundred rows. This cuts first-call Worker processing from 12 to 5 ms at 250 places (and removes its dependence on history) at the price of about twice the rows READ; the equality with the old path is tested card for card | G-26; owner brief 5 |
| DEC-064 | Turnstile answers must be for this site and this form (hostname and action), and the visitor's address is never sent to Cloudflare | spec 05 |
| DEC-065 | A write that fails with SQLITE_BUSY is repeated (a D1 batch is atomic, so nothing was committed). Production D1 serialises writes; this steadies the local emulator, where two Workers share one SQLite file | `packages/shared/src/db.ts` |
| DEC-066 | The base-map style is one variable (`MAP_STYLE_ID`) and provisional until co-design; the owner runs `npm run check:maptiler -- --yes` against their own key; the agent never has or needs one | `docs/MAPTILER_SETUP.md` |
| DEC-049 | The traceability matrix gets a `Superseded` status (must name the replacing `PD-` requirement) so replaced requirements stay visible without counting as outstanding | spec/07 |

## Deviations from the package

| Where | Deviation | Why | Record |
|---|---|---|---|
| Tooling | No ESLint; TypeScript 7; no `@cloudflare/workers-types` | Compatibility and fewer dependencies | ADR-0003, ADR-0005 |
| Test harness | `getPlatformProxy` and spawned `wrangler dev` instead of a Miniflare/vitest pool | Alpha/beta APIs | ADR-0002 |
| Repo | Public repository under a different name than first created; one force-push on unmerged branches (owner-approved) | Owner request; protection and a clean public history | ADR-0004, DEC-010, DEC-011 |
| Public design | **Proposed:** the owner's Product Direction Change replaces the public-facing design in spec/04 and the visitor journey in spec/01 (nine requirements Superseded, PD-01 to PD-20 added); the map is built as the homepage view after design approval | Owner direction, 1 Dec 2026 | spec/07, ADR-0006 |
| Static assets | Short caching, not content-hashed filenames | Simplicity; spec allows short cache when not hashed | AR-20 |
| Pilot data | The staging site shows fifteen **real** Newcastle and Gateshead places with only each venue's published information (no assessments, none marked official); two optional columns record the venue page and the day it was read; the made-up places are kept apart for rehearsals | Owner direction, 2 Dec 2026 (option chosen: two optional columns) | ADR-0007, docs/PILOT_PLACES.md |
