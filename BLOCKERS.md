# Blockers

**Right now nothing blocks development.** Every open item below is an external account, approval or human activity. Development continues locally with a fictional "Example City", fictional fixtures, a local D1 database and test doubles. Nothing is deployed, nothing costs money and no credential exists in the repository. Details and exact owner actions: [docs/OWNER_GATES.md](docs/OWNER_GATES.md). Requirement-level status: [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) (rows marked `Gated` or `Human`).

Legend — **Blocks**: what cannot be completed until this is resolved. **Workaround**: what the agent does meanwhile.

## Open

| ID | Blocker | Blocks | Workaround in use | Needed from the owner | Related |
|---|---|---|---|---|---|
| B-01 | **Account and `workers.dev` subdomain exist and Wrangler is logged in (2 Dec 2026, read-only checks: the account is empty).** Still needed: your approval of the staging plan (`npm run staging -- plan`), then the staging D1 database; production D1 | Any deployment; real database ids | `wrangler dev` with local D1; config blocks marked `OWNER_SUPPLIED` and refused by `verify-config --deploy` | Create the account (MFA), supply account id and D1 ids (identifiers only) | OS-01, OS-02, DL-09 |
| B-02 | Cloudflare Access on the admin hostname | Real admin sign-in on staging/production | The admin Worker and staff interface are built and tested; it fails closed (503) without Access; a test-only sign-in (local and test only) drives the preview | Enable Access (free), choose the allowed moderator emails, supply issuer and AUD | OS-03, SC-02, SC-03 |
| B-03 | **Staging widget created and its secret rotated (2 Dec 2026); Cloudflare answers and our verifier turns bad tokens away.** Not proved: that the secret is live (only a real token can show that) and that the original secret is dead (Cloudflare cannot be asked with a made-up token; its widget no longer exists). Open: a real token (an automated browser is refused by Turnstile, so one manual send on the deployed staging site); the production widget and secret | Live public intake | Local verification double, test-only; staging secret in the Keychain, never in the repository | Create staging and production widgets; set secrets with `wrangler secret put` | OS-04, SC-06 |
| B-04 | **Done for staging 2 Dec 2026:** key restricted to the staging address (proved: 200 for it, 403 for another), Dataviz Light renders. Open: production key; the free-plan terms check for non-commercial charity use (yours) | Live basemap tiles | Map is built list-first; real-tile path tested against a stubbed host; setup guide and owner-run key check (`docs/MAPTILER_SETUP.md`); no map without a key outside local | Create keys restricted to the real hostnames; confirm non-commercial eligibility and attribution | OS-07, AR-22, DS-14 |
| B-05 | Pilot city, country, time zone, bounding box | Production release; real geography | Fictional "Example City" in open ocean | Supply values (and a polygon if required) | OS-08 |
| B-06 | Charity name, logo and real contact addresses | Real privacy, accessibility and contact pages; release | Pages say "the partner has not yet provided …"; no address is invented | Supply support and privacy emails, branding | OS-08, DS-19 |
| B-07 | Ethics, safeguarding, data-controller, retention approval; moderator names and cadence | Turning on public contributions | All `ENABLE_*` flags are `false`; `intake_settings.paused = 1` | Partner decisions; named moderator and backup | OS-09, SC-19, PR-03, PR-38 |
| B-08 | Co-design validation of the rubric, anchors and icons with two or more neurodivergent contributors | The "officially assessed" claim and release | Framework v1.0 is labelled proposed; wording is neutral | Schedule and run sessions | OS-10, DS-24 |
| B-09 | Human accessibility testing: VoiceOver, NVDA, real iOS/Android, usability sessions, independent audit | Any conformance claim; release | Automated axe (WCAG 2.2 A/AA tags, 3 engines), keyboard, reflow and contrast checks; never marked done | People with the devices and assistive technology | T-X03, T-X04, DS-22 |
| B-10 | Deployment path (owner `wrangler login` or scoped token in a protected GitHub environment) | Staging and production deployment | CI deploys nothing; no deploy script exists | Choose the path; never paste tokens in chat | OS-05, DL-09 |
| B-18 | **Measured on staging 2 Dec 2026 (15 places, 143 sampled requests, free plan): CPU median 3 to 6 ms, 95th percentile 8 to 12 ms, highest 14 ms; 10 of 143 over 10 ms, none failed.** Headroom is thin on the HTML pages; the 250-place ceiling is still unmeasured on real infrastructure | Confidence about the free plan's 10 ms limit near 250 places | If failures appear: lighter page markup (icon sprite) before anything else; list counted inside D1 (G-26) | Re-measure when the pilot has more places or real traffic | G-26, T-O04 |
| B-19 | **Three venue pages refused automated reading (HTTP 403), so their guidance is not on staging:** Life Science Centre (life.org.uk/visit/accessibility), Gateshead Central Library (gateshead.gov.uk/article/9037) and the council page for Saltwell Park (the Friends' page was read, a volunteer group's). Also: staff training is rarely published, and several pages show no update date. | Complete profiles for those three; confidence in venue facts that may have changed | Those places show their identity and a link only (Saltwell: no link), "Not yet assessed", nothing invented | A person reads the three pages and adds the facts in the team area once it is configured (or tells me what they say); a venue contact for each would let us confirm instead of rely on a web page | ADR-0007, docs/PILOT_PLACES.md |
| B-11 | Release approval and post-project ownership | Production release | Not needed for development | Explicit go-ahead; named owner | OS-12, DL-17 |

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
| R-06 | B-15 owner approval of the v2 designs; B-16 photography; B-17 slim read model and cache | 1 Dec 2026: approved in principle with refinements (spec/07); photography deferred; lightweight list model and a 60-second public cache built |
| R-05 | B-12: which place types need weather | 1 Dec 2026: owner decided it follows the assessed environment (indoor, part-outdoor, outdoor) declared by the assessor, not the place category; implemented in the validator |
| R-07 | B-14: PRs #6 and #7 waited for the owner's merge (the agent may not merge without an instruction) | 1 Dec 2026: owner said "create a merge commit" after being shown all four open PRs; the agent merged #6, #7, #8 and #9 in order with merge commits, retargeting each to `main` first. The instruction named no PRs beyond that list, so it is **not** a standing permission (DEC-020) |
| R-04 | G-23 whether to build the mobile menu | 1 Dec 2026: owner asked for it; built and merged (PR #5) |
