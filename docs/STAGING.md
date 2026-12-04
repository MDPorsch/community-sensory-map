# Staging: exact steps

**Live now (2 Dec 2026):**
- **Public site:** `https://sensory-map-staging.<your-subdomain>.workers.dev`. 15 **real places** across Newcastle and Gateshead (the venues' own published information, nothing assessed; see [PILOT_PLACES.md](PILOT_PLACES.md)) on a **real map** (MapTiler *Outdoor v4* drawn by MapLibre, with an optional hills view; the key is restricted to this address; see [MAPPING.md](MAPPING.md)), the **Tyne & Sense** design ([DESIGN.md](DESIGN.md), [BRAND.md](BRAND.md)), licensed venue photographs ([PHOTOS.md](PHOTOS.md)), "Test version" banner, not indexed, visitor sending **off**.
- **Team area:** `https://sensory-map-admin-staging.<your-subdomain>.workers.dev`, deployed but **dark**: without its Cloudflare Access values it refuses every request (503 "not configured", tested). Nothing is exposed while it waits.
- In your Cloudflare account, and nothing else: the D1 database `sensory-map-staging`, the two Workers (free plan, workers.dev, no preview URLs) and the Turnstile widget `sensory-map-staging`. Production does not exist.

**Still to come (you, when ready):** the Access issuer and AUD, the staff list, and an Access application on the public staging address for invited testers. Until the team area is configured, places and reviews cannot be changed (there is nobody to sign in), so testers see the venue-published information and no assessments. Visitor sending stays off until the public address is behind Access and `npm run check:staging` has verified it (the tooling refuses otherwise).

## The hosted demonstration (simulated ratings, owner decision 3 Dec 2026)
The public staging address shows the 15 real places with **simulated** ratings, labelled on every page (ADR-0009, docs/DEMO.md). It needs `DEMO_MODE=true` in `staging.env`, then `npm run staging -- deploy public --yes` and `npm run demo -- staging --yes` (guarded, backs up first). `npm run demo -- staging-remove --yes` takes it away again. The team area stays dark and live submissions stay off.

## Giving the team area its Access values (when you have them)

1. Put `ACCESS_ISSUER=https://<team>.cloudflareaccess.com` and `ACCESS_AUD=<the application's audience tag>` in `staging.env`.
2. Write the staff list to a private file outside the repository (see below), then:
   `npm run staging -- deploy admin --yes` and `STAFF_ALLOWLIST_FILE=~/private/staff.json npm run staging -- secrets --yes`.

## How the configuration is kept (nothing owner-specific is committed)

The committed `wrangler.jsonc` files keep `OWNER_SUPPLIED`. Your values live in **`staging.env`** (git-ignored; it holds the account id, the two staging addresses, the public Turnstile site key and, later, the database id, city and public keys: **no secrets**). `npm run staging` lays them over a copy of the committed configuration, refuses anything unsafe (a secret in the file, a production address, a missing value), and deploys from that copy. **Secrets** live in your macOS Keychain and are sent to Cloudflare on standard input only.

```sh
npm run staging -- plan                # what would be created, with every value: read this, nothing is changed
npm run staging -- verify              # every rule, offline
npm run staging -- account             # read-only: confirms the login is your account; lists what exists
npm run staging -- create-db --yes     # creates the staging D1 database (done)
npm run staging -- migrate --yes       # (after approval) apply the migrations to the staging database
npm run staging -- seed --yes          # (after approval) the 15 real places, into an EMPTY database only
npm run staging -- reseed --yes        # replaces the places an earlier seed wrote with the current real ones; refuses if any visitor, staff or hand-made work exists
npm run staging -- deploy public|admin --dry-run    # builds the bundle, deploys nothing
npm run staging -- deploy admin --awaiting-access --yes   # (done) the team area before its Access values: refuses everything
npm run staging -- drill --yes         # backup and restore drill on a temporary copy (done)
npm run staging -- deploy public|admin --yes        # (after approval)
npm run staging -- secrets --yes       # (after approval) sets the three secrets on the deployed Workers
npm run staging:turnstile -- status | verify        # the widget
npm run check:staging                  # live checks of the deployed site
```

## Decided (owner, 2 Dec 2026)

Pilot area **Newcastle upon Tyne & Gateshead** (boundary `[-1.6900,54.9350,-1.5500,55.0150]`, a configurable pilot boundary, not an official one), United Kingdom, Europe/London, British English. Contact: the project mailbox for support and privacy (provisional). **No partner**: none is named or implied anywhere on the staging site until one is confirmed. Reviewers **may publish places that have not been officially assessed** on staging (labelled as community places; none is marked officially verified). Invited testers may send things **in principle, but all three sending switches stay off** until controlled tester access exists and is verified: `npm run staging` refuses to turn them on without `PUBLIC_ACCESS_RESTRICTED=true`, which is set only after `STAGING_PUBLIC_RESTRICTED=1 npm run check:staging` passes.

**The staging data (from 2 Dec 2026): fifteen real places**, nine in Newcastle and six in Gateshead, approved by the owner: libraries, museums and galleries, shopping, rail and Metro, parks and a concert hall. Each carries only **what the venue itself publishes**, in our words: a short summary, the quiet space where the venue lists one, and facilities (confirmed only where published; anything else is "not confirmed", never "not present"), with the day it was read and a link to the venue's page. **There are no ratings, visits, visitor reports or approvals, no place is marked officially verified, and no closure is invented.** Every profile says "Not yet assessed" once, instead of repeating "no information yet" for each category. The sources, coordinates and everything that could not be confirmed are in [PILOT_PLACES.md](PILOT_PLACES.md), generated from `scripts/lib/pilot-places.ts` and kept in step by a test. Three venue sites refused automated reading (Life Science Centre, Gateshead Central Library and the Gateshead Council page for Saltwell Park): those places show only their identity and a link until a person reads the page and adds the facts.

**The made-up places are kept apart.** `scripts/lib/fictional-dataset.ts` still holds fifteen clearly fictional places (official and community evidence, conflicting ratings, stale assessments, a closure, a moderation queue) for local rehearsals; `npm run staging:seed -- --fictional` writes them to a file for a LOCAL database. The staging command cannot load them into Cloudflare (a test checks it), and the two sets never mix: real places have different ids, no observations and no fictional text.

## What I still need from you

1. **Approve the final plan** (`npm run staging -- plan`): one D1 database `sensory-map-staging`; two Workers `sensory-map-staging` and `sensory-map-admin-staging` on your workers.dev subdomain; a free Cloudflare Access application for the team area. Then I run: create the database, migrate, seed, deploy, set secrets. **Nothing remote is created until you say so.**
2. **Cloudflare Zero Trust (Access), in the dashboard** (Wrangler has no command for it and I will not ask for a broader token):
   - *Zero Trust*: choose a team name; this gives `https://<team>.cloudflareaccess.com` = `ACCESS_ISSUER`. If it asks for a **payment method, stop and tell me**: that conflicts with the zero-budget rule.
   - *Access controls, Applications, Add, Self-hosted*: hostname `sensory-map-admin-staging.<your-subdomain>.workers.dev`; an **Allow** policy listing the staff emails (email one-time PIN is enough). Copy the **Audience (AUD) tag** from *Additional settings* = `ACCESS_AUD`. Send me the issuer and AUD (identifiers, not secrets). The Worker verifies the token itself too, so the address is protected twice.
   - **For invited testers (before any sending is switched on):** a second Access application on `sensory-map-staging.<your-subdomain>.workers.dev` with an Allow policy for the testers' emails. Then I verify that signed-out visitors are turned away, set `PUBLIC_ACCESS_RESTRICTED=true`, and only then can the sending switches be turned on. Until then the public staging site is open to read (not indexed, labelled "Test version") and nothing can be sent.
3. **MapTiler key** for staging, restricted to `https://sensory-map-staging.<your-subdomain>.workers.dev`, and your chosen **style**: [MAPTILER_SETUP.md](MAPTILER_SETUP.md) steps 1 to 5. The key is a browser key (visible to visitors by design; not a secret).
4. **The staff list**, in a private file **outside the repository**, for example `~/private/staff.json`:
   `{"first.person@charity.example":["moderator","assessor"],"second.person@charity.example":["moderator"]}`
   Roles: `moderator` (reviews, adds places, publishes, pauses) and `assessor` (records official assessments). At least two `moderator`s, so a reviewer who is not the assessor always exists. Then I run `STAFF_ALLOWLIST_FILE=~/private/staff.json npm run staging -- secrets --yes`. (Emails are personal data: they go to Cloudflare as a secret and nowhere else.)

## Turnstile (staging widget exists; what is and is not verified)

- Created with `wrangler turnstile widget create`: **Managed** mode, one allowed hostname, region world, no Enterprise options. The pages ask for it as `interaction-only`, so nothing is shown unless a person is actually asked to do something; it follows the light or dark appearance; if it cannot run the person is told plainly and pointed to *contact us*; if it is slow, Send waits a few seconds instead of scolding.
- **Credentials:** the site key (public) is in `staging.env`. The secret key went from Cloudflare straight into the Keychain item `sensory-map-staging-turnstile`: never printed, never in a file, a log or a command line. It reaches the Worker only through `npm run staging -- secrets --yes`.
- **Rotated 2 Dec 2026** because the first secret was written to a Wrangler log on this Mac (deleted; it never left the machine). Wrangler has no rotate command, so the widget was deleted and created again with the same settings (`npm run staging:turnstile -- rotate --yes`; the creating command now logs to a private temporary folder deleted straight afterwards). **Honest limit:** a made-up token cannot tell a live secret from a deleted widget's: Cloudflare answers "invalid response" for both (I tried, for ten minutes), so "the old secret is dead" cannot be proved that way. What is true: the old widget and its site key no longer exist, so it can issue no token for the old secret to verify; and the current secret appears in no Wrangler log or repository file (`npm run staging:turnstile -- status`).
- **Not yet verified: a real token.** An automated browser is (rightly) refused by Turnstile (widget error 600010), so the first real check is by hand on the deployed site, once sending is permitted: send one *Suggest a place* from a normal browser, expect the reference. Replay (a token works once) and the hostname and action checks are covered by tests with Cloudflare's response shape and get their real check from that first send.
- **To rotate again:** `npm run staging:turnstile -- rotate --yes`, then `npm run staging -- secrets --yes`.

## Variables (all non-secret, all in `staging.env`)

| Variable | Public Worker | Team-area Worker | Value |
|---|:-:|:-:|---|
| `PUBLIC_ORIGIN`, `ADMIN_ORIGIN` | yes | yes | already set: `https://sensory-map-staging.<your-subdomain>.workers.dev`, `https://sensory-map-admin-staging.<your-subdomain>.workers.dev` |
| `STAGING_D1_ID` | yes | yes | printed when the database is created (an identifier) |
| `CITY_NAME`, `CITY_COUNTRY`, `CITY_TIME_ZONE`, `CITY_BOUNDS_JSON` | yes | yes (keep identical) | **set** (Newcastle upon Tyne & Gateshead) |
| `PARTNER_NAME`, `SUPPORT_EMAIL`, `PRIVACY_EMAIL` | yes | no | **set** (`PARTNER_NAME` empty: no partner is named; the contact is the provisional project mailbox) |
| `TURNSTILE_SITE_KEY` | yes | no | **set** |
| `MAPTILER_KEY`, `MAP_STYLE_ID` | yes | no | item 3 above (`MAP_STYLE_ID` defaults to `streets-v4`) |
| `ACCESS_ISSUER`, `ACCESS_AUD` | no | yes | item 2 above |
| `ENABLE_COMMUNITY_LOCATIONS` | yes | yes | **`true`** (approved for staging; the same in both) |
| `ENABLE_CONTRIBUTIONS`, `ENABLE_SUGGESTIONS`, `ENABLE_CORRECTIONS` | yes | yes | **`false`** until `PUBLIC_ACCESS_RESTRICTED=true` (set only after the restricted-access check passes) |
| `PUBLIC_ACCESS_RESTRICTED` | tooling only | tooling only | `false` now; never sent to a Worker |

Secrets (never in this file): `RATE_HMAC_SECRET` and `TURNSTILE_SECRET` (public Worker), `STAFF_ALLOWLIST_JSON` (team-area Worker).

## GitHub workflow (optional)

`.github/workflows/staging.yml` is manual only (never on a push or pull request) and staging only. Choosing `verify` changes nothing; `deploy` runs the tests, then deploys the two staging Workers. It needs the protected `staging` environment on GitHub with (a) a variable `STAGING_ENV` holding the lines of `staging.env` and (b) a secret `CLOUDFLARE_API_TOKEN` limited to **Workers Scripts: Edit, D1: Edit, Account Settings: Read** on this one account, plus required reviewers on the environment. You do not need it: the same commands work from your Mac with your own login. If you want it, create the token yourself in the dashboard and put it only into the GitHub environment.

## Checks I will ask you to run (and what they prove)

1. **`STAGING_PUBLIC_URL=https://sensory-map-staging.<your-subdomain>.workers.dev STAGING_ADMIN_URL=https://sensory-map-admin-staging.<your-subdomain>.workers.dev npm run check:staging`**: 17 checks: the staging banner, no placeholder map, a real map key, HTTPS-only, strict content-security-policy, no secret in the public settings, the test token refused, the team area turned away when signed out (five pages and assets), a forged staff token refused, no preview sign-in, no made-up staff on the sign-in page. Paste me its output.
2. **Sign in** to the team area as a real staff member, then as a person who is not on the list (expect to be turned away). Confirm each role sees only its own screens.
3. **Turnstile, by hand**: see the Turnstile section above, once sending is permitted.
4. **Measuring Worker CPU and D1 use on staging** (what I could not measure locally, B-18; run `npm run staging -- generate` first so the generated configuration exists). Needs your go-ahead, because it makes about 100 requests to staging:
   - temporarily deploy the public Worker with `npm run staging -- deploy public --yes --measure` (no list cache, so every request does the full work), then run `npx wrangler tail --env staging --config apps/public/wrangler.staging.generated.jsonc --format json > tail.jsonl` while requesting `/`, `/api/v1/locations` and a place page about 30 times each; stop it, then `npm run staging:cpu < tail.jsonl`. Whether `wrangler tail` JSON carries a CPU field is not confirmed; if it does not, read *Workers & Pages, the Worker, Metrics, CPU time* in the dashboard, and tell me the p50 and p99.
   - D1 use: `npx wrangler d1 insights sensory-map-staging --time-period 1h --sort-by reads --json > insights.json`.
   - redeploy with `npm run staging -- deploy public --yes` afterwards. The free limits to compare against are 10 ms CPU per request and 5,000,000 D1 rows read per day (check both on Cloudflare's current limits pages).
5. **Backup and restore drill** (never against production). Local rehearsal of the tooling already passes (`tests/integration/restore-rehearsal.test.ts`); the real one proves your account and your files:
   ```sh
   npx wrangler d1 export sensory-map-staging --remote --env staging --config apps/public/wrangler.staging.generated.jsonc --output ~/private/staging-backup.sql
   npx wrangler d1 create sensory-map-staging-restore-test
   npx wrangler d1 execute sensory-map-staging-restore-test --remote --file ~/private/staging-backup.sql
   ```
   Then compare a few rows and the row counts in both databases (dashboard, *D1*), delete `sensory-map-staging-restore-test`, and keep the backup file **outside the repository and encrypted** (it holds private notes). Cloudflare's *Time Travel* gives 7 days of point-in-time recovery on the free plan (their current limits page): note the date you tried it.

## What I keep checking from this side

Every change is gated by tests that run the real Workers as staging and production would run them: no preview sign-in, no test double, no placeholder map, no sharing without a real person check, banner on staging only, no secrets or test settings in the committed configuration (`tests/integration/isolation.test.ts`); every staff change shows on the next public request in every Worker process, including moving a pin, archiving and withdrawing (`tests/integration/cache-invalidation.test.ts`).

## Taking staging down

Delete the two Workers and the staging database in the dashboard; delete the Zero Trust application and the Turnstile widget; revoke the MapTiler key. Nothing in production is touched.
