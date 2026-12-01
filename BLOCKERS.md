# Blockers

**Right now only the frontend rework and the map wait for you (B-15, the design approval); everything else continues.** Every open item below is an external account, approval or human activity. Development continues locally with a fictional "Example City", fictional fixtures, a local D1 database and test doubles. Nothing is deployed, nothing costs money and no credential exists in the repository. Details and exact owner actions: [docs/OWNER_GATES.md](docs/OWNER_GATES.md). Requirement-level status: [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) (rows marked `Gated` or `Human`).

Legend — **Blocks**: what cannot be completed until this is resolved. **Workaround**: what the agent does meanwhile.

## Open

| ID | Blocker | Blocks | Workaround in use | Needed from the owner | Related |
|---|---|---|---|---|---|
| B-01 | Cloudflare account, `workers.dev` subdomain, D1 databases (staging, production) | Any deployment; real database ids | `wrangler dev` with local D1; config blocks marked `OWNER_SUPPLIED` and refused by `verify-config --deploy` | Create the account (MFA), supply account id and D1 ids (identifiers only) | OS-01, OS-02, DL-09 |
| B-02 | Cloudflare Access on the admin hostname | Real admin sign-in on staging/production | Admin Worker fails closed (503); P4 uses a test-only JWT signer that production refuses | Enable Access (free), choose the allowed moderator emails, supply issuer and AUD | OS-03, SC-02, SC-03 |
| B-03 | Turnstile widgets and secrets | Live public intake | P3 uses Cloudflare's documented test keys and a local verification double, test-only | Create staging and production widgets; set secrets with `wrangler secret put` | OS-04, SC-06 |
| B-04 | MapTiler account, restricted keys, terms check | Live basemap tiles | Map is built list-first; tiles mocked in tests; map shows "unavailable" without a key | Create keys restricted to the real hostnames; confirm non-commercial eligibility and attribution | OS-07, AR-22, DS-14 |
| B-05 | Pilot city, country, time zone, bounding box | Production release; real geography | Fictional "Example City" in open ocean | Supply values (and a polygon if required) | OS-08 |
| B-06 | Charity name, logo and real contact addresses | Real privacy, accessibility and contact pages; release | Pages say "the partner has not yet provided …"; no address is invented | Supply support and privacy emails, branding | OS-08, DS-19 |
| B-07 | Ethics, safeguarding, data-controller, retention approval; moderator names and cadence | Turning on public contributions | All `ENABLE_*` flags are `false`; `intake_settings.paused = 1` | Partner decisions; named moderator and backup | OS-09, SC-19, PR-03, PR-38 |
| B-08 | Co-design validation of the rubric, anchors and icons with two or more neurodivergent contributors | The "officially assessed" claim and release | Framework v1.0 is labelled proposed; wording is neutral | Schedule and run sessions | OS-10, DS-24 |
| B-09 | Human accessibility testing: VoiceOver, NVDA, real iOS/Android, usability sessions, independent audit | Any conformance claim; release | Automated axe (WCAG 2.2 A/AA tags, 3 engines), keyboard, reflow and contrast checks; never marked done | People with the devices and assistive technology | T-X03, T-X04, DS-22 |
| B-10 | Deployment path (owner `wrangler login` or scoped token in a protected GitHub environment) | Staging and production deployment | CI deploys nothing; no deploy script exists | Choose the path; never paste tokens in chat | OS-05, DL-09 |
| B-11 | Release approval and post-project ownership | Production release | Not needed for development | Explicit go-ahead; named owner | OS-12, DL-17 |
| B-12 | Decision: which place types count as outdoor or part-outdoor (official weather field required) | Official assessment form (P4) | Validator takes a `requireWeather` flag; proposed default park, transport, leisure | Confirm or change the list | G-20 |
| B-15 | **Owner approval of the v2 mobile and desktop designs** (and of the collapsed-preferences deviation, DEC-018) | The frontend rework and the map (P2c-4); nothing else | Technical remediation, specifications, measurement and documentation proceed; the application's frontend is untouched | Review [docs/design/v2/](docs/design/v2/) and answer the seven questions at the end of [spec/07](spec/07-product-direction-v2.md) | PD-19, DEC-017, DEC-018 |
| B-16 | Photography: licensed venue images and an agreed storage approach (a schema change needs an ADR), or a decision to ship without photos | Photos on cards and profiles | A labelled empty photo slot in the designs | Supply rights-cleared images and decide storage, or confirm none | PD-05, G-28 |
| B-17 | Slim list read model and a short edge cache (free-tier CPU and row headroom at 250 places; list payload cap) | Confidence at the pilot ceiling; not the pilot start | Windowed reads are in; numbers in TEST_RESULTS; fine at 15 places | Agree to build both with the card redesign (recommended) | G-26, G-27, AR-20, AR-24 |

## Housekeeping (not blocking)

| ID | Item | Owner action |
|---|---|---|
| B-13 | The first, private repository `MDPorsch/sensory-map` still exists (kept untouched after the public repo was created) | Delete it in GitHub settings if no longer wanted; the agent's token has no delete permission by design |

## Resolved

| ID | Was | Resolved |
|---|---|---|
| R-01 | Branch protection unavailable on a private repo (GitHub Free) | 1 Dec 2026: repository made public; `main` protected (ADR-0004) |
| R-02 | Required status check `check` could not be added while PR #1 had no CI workflow | 1 Dec 2026: added after PR #1 merged |
| R-03 | G-22 whether to hide rare time-of-day bands | 1 Dec 2026: owner decided not to hide them |
| R-04 | B-14: PRs #6 and #7 waited for the owner's merge (the agent may not merge without an instruction) | 1 Dec 2026: owner said "create a merge commit" after being shown all four open PRs; the agent merged #6, #7, #8 and #9 in order with merge commits, retargeting each to `main` first. The instruction named no PRs beyond that list, so it is **not** a standing permission (DEC-020) |
| R-04 | G-23 whether to build the mobile menu | 1 Dec 2026: owner asked for it; built and merged (PR #5) |
