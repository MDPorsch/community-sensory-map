# Owner gates — what only you (or the partner) can provide

Nothing here has been done on your behalf. No accounts were created, nothing was deployed, nothing costs money. The agent continues to build everything else locally with fictional fixtures; each gate says exactly what it blocks. Source: `OWNER_SETUP.md` (authoritative), condensed and tracked here. Tick items as you complete them and give the agent **identifiers only** (never secrets) in chat.

Legend: 🔴 blocks release · 🟠 blocks staging · 🟡 blocks a feature · ⚪ can wait until handover

## A. Decisions and approvals

| # | Item | Blocks | Needed from you |
|---|---|---|---|
| A1 | 🔴 Approval of the revised scope (native community submissions, suggestions, managed DB, admin access, moderation) as a change to the original PMP | Community mode in production | Written partner/ethics approval; until then `ENABLE_*` flags stay `false` and `intake_settings.paused = 1` |
| A2 | 🔴 Pilot city, country, IANA time zone, bounding box (polygon if required) | Production release | Values for `CITY_NAME`, `CITY_COUNTRY`, `CITY_TIME_ZONE`, `CITY_BOUNDS_JSON` |
| A3 | 🔴 Charity/partner name, logo (with rights), working title confirmation | Production release | Branding assets or confirmation to use the text wordmark |
| A4 | 🔴 Real support email and privacy contact | Privacy/accessibility/contact pages, release | Two real addresses (`SUPPORT_EMAIL`, `PRIVACY_EMAIL`). The agent will not invent any |
| A5 | 🔴 Ethics, safeguarding, data controller, retention, processor/transfer review (Cloudflare, MapTiler, Access identity data) | Public intake | Partner decision on controller and retention (spec 05 proposes defaults) |
| A6 | 🟡 Whether community-only venues may appear before formal assessment | `ENABLE_COMMUNITY_LOCATIONS` | Yes/no (default **no**) |
| A7 | 🔴 Named moderator + backup, review cadence, escalation route | Public intake | Names (emails go in the protected allowlist, not the repo). If nobody can moderate, intake stays off |
| A8 | 🔴 Rubric/anchor/icon validation with ≥2 neurodivergent contributors; pilot venues; assessor team | "Official" badge, release | Co-design sessions (human work) |
| A9 | 🔴 Production release approval and post-project ownership (repo, Cloudflare, backups) | Release / handover | Your explicit go-ahead; named owner |
| A10 | 🟡 Merging PRs and approval gates | Everything on `main` | The repository is public (`MDPorsch/community-sensory-map`) and `main` requires pull requests. The agent opens PRs and **does not merge them**; you merge, in order, using "Create a merge commit". After PR #1 is merged the agent (or you) should add the required check `check` (see ADR-0004). To remove the old private repository `MDPorsch/sensory-map`, delete it in GitHub settings (the agent cannot) |
| A11 | ✅ **Done 1 Dec 2026:** the v2 direction is approved in principle with refinements (spec/07). Remaining: review the interactive preview (`npm run preview`) and say what to change | — | Feedback on the preview |
| A12 | ✅ **Decided 1 Dec 2026:** photography deferred; no stock, AI-generated or placeholder images; no new storage. Revisit only if authentic, legitimately sourced photographs become available | — | — |
| A13 | 🟡 Co-design sessions with neurodivergent contributors (wording, the shape of the sharing form, the first-visit test in spec/07). Sessions and participants are arranged through the project team and the partner organisation; design choices stay provisional until then | Treating any design choice as final | Dates and participants, through the project team |
| A14 | 🟡 After the first deployment: check HSTS on the real host, `curl -sI https://<host>/ \| grep -i strict-transport` and the same for `/assets/css/styles.css`, `/api/v1/locations`, `/api/v1/locations.geojson` and a 404; expect `max-age=31536000` on staging and production only (SM-004) | Confidence in the edge, not development | Run it once the owner deploys |

## B. Accounts and provisioning (agent cannot do these)

| # | Item | Blocks | What to supply |
|---|---|---|---|
| B1 | ✅ **Provided 2 Dec 2026** (account id and workers.dev subdomain; kept in the git-ignored `staging.env`). Remaining: approve the staging plan | Any deployment | `npm run staging -- plan`, then "approved" |
| B2 | 🟠 D1 databases `sensory-map-prod` and `sensory-map-staging` | Staging/prod | Database names and IDs (not secrets) |
| B3 | 🟠 Cloudflare Access (free Zero Trust, email OTP) protecting the **admin** Worker, separate staging app | Admin, all writes | Team issuer URL and one AUD per environment; two test emails (one allowed, one not). If Access is unavailable: admin/writes stay disabled — no homemade passwords |
| B4 | 🟠 Turnstile: **staging widget created 2 Dec 2026** (Managed mode, staging hostname only; secret in your Keychain). Production widget still to do, separately | Public intake | Approval to create the production widget when production is approved |
| B5 | 🟡 MapTiler free account, origin-restricted key per environment, terms check for non-commercial charity use | Live basemap | Public keys + allowed hosts. Without it: list-first mode, map shows "unavailable" |
| B6 | 🟠 Deployment path: `wrangler login` run by you **or** a scoped API token in a protected GitHub environment | Deploy | Choose one; never paste tokens in chat |
| B7 | ⚪ Moderator emails via protected admin configuration | Admin roles | `STAFF_ALLOWLIST_JSON` as a Worker secret |

## C. Human testing that cannot be automated or faked

VoiceOver/iOS, NVDA/Windows, real iOS/Android devices, usability sessions with neurodivergent contributors, restore drill, observed maintainer run-through of `MAINTENANCE.md`, independent accessibility audit. The agent will run what automation can (axe, Playwright, Lighthouse) and will list these as **not yet done** in every release note until a person does them.

## What continues without you

P1–P6 development locally, local D1 with fictional fixtures, mocked Turnstile/Access in the test harness only (runtime refuses in production), CI on PRs without any credentials. Never enabled without you: production deployment, paid features, billing details, publication of real data, public submission.
