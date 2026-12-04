# The demonstration: real places, simulated observations

For showing the finished product to a project team and to invited visitors. It uses the REAL stack (the public Worker, the team-area Worker, the real database, rating framework, aggregation, filters, validation and moderation) on the 15 real pilot places, with **simulated** sensory evidence so every screen has something to show. **It runs in two places: on your computer (`npm run demo`, with the team area and the full lifecycle), and on the existing public staging address** (owner decision, 3 Dec 2026: simulated ratings published there, labelled, with the team area still protected and live submissions still off; see "On the staging address").

## Run it
```sh
npm run demo            # about 30 seconds; Ctrl+C stops it and deletes everything
```
It prints two addresses: the public site (`http://127.0.0.1:8787`) and the team area (`http://127.0.0.1:8788`, choose a made-up staff member on the sign-in page). Open exactly those addresses.

## What is simulated, and how you can tell
- **30 structured assessments** (two at each place, on different days, at different times, by different made-up assessors, reviewed by a different made-up reviewer) and about **150 approved visitor reports**, in very different amounts per place (3 to 20), covering all eight characteristics, all times of day, different weather and conditions, and some sharp disagreements (an event, a school group, a quiet hour). About **10 contributions wait for review**, plus **3 suggestions** and **3 correction requests**. Generated deterministically (`scripts/lib/demo-evidence.ts`): the same demonstration every time.
- Everything is computed by the real code: nothing is hard-coded in the pages.
- **Never genuine, never official.** Every place stays community-labelled (the structured assessments use the framework's `official` evidence source because that is what an assessor's visit is called, but no place is marked officially verified). Every page says **"Demonstration version — real locations, simulated ratings and visitor experiences."** (team area too, which adds "This is the team area."), and the evidence lines say "Based on 8 simulated visitor reports" / "simulated assessments". Rows are tagged: ids `20000000-0000-4000-8000-*`, request ids `demo-seed-*`, staff ids `demo-*`.
- The venues' own published information (summaries, quiet spaces, facilities, links, photographs) is real and separate: it is exactly what the staging site shows (`docs/PILOT_PLACES.md`).

## Try the whole lifecycle (about five minutes)
1. **Explore**: search ("library"), open Preferences and choose Quiet under Sound, choose a pin (it previews under the map on a phone and over it on a desktop), switch to List.
2. **Understand**: open Eldon Square (many conflicting reports) and Shipley Art Gallery (few, calm). See "How it feels", "By time of day", the quiet space and Good to know.
3. **Share**: on a place, Share your experience, answer one or two questions, Send. You get a reference and the three steps.
4. **Review** (team area, as the reviewer): To check shows the queue with your new item; open it, approve it. It is on the public page immediately (reload the place).
5. **Suggest** a place and **report a problem** on a place; both appear under To check for a person to read; nothing changes until they do.
6. **Reset**: stop and start `npm run demo` (local), or `npm run demo -- reset --yes` for a hosted demonstration database.

## Safe by construction
- **Production can never have demonstration switched on**: both Workers refuse `DEMO_MODE=true` when `APP_ENV=production` (tested), and no committed deployment configuration contains `DEMO_MODE`: staging gets it only from the git-ignored `staging.env`.
- **The generic staging command cannot load it**: `scripts/staging.ts` has no reference to demonstration code (tested). Simulated rows reach staging only through `npm run demo -- staging`, with the guards above. `npm run demo -- audit` is a read-only check: production must hold no demonstration row (it fails if one appears); staging reports its count.
- **The reset only works on a demonstration database**: it refuses unless the database is named `sensory-map-demo`, carries the demonstration marker, and holds nothing but the 15 real places; it deletes children before parents, never touches the schema or the intake switch, and records that it happened. The real places' facts are not lost either way: they are in code and regenerate (`pilotSeedSql`).
- **Labelled before loaded**: the load refuses unless `DEMO_MODE=true`, and the Worker is deployed with it first, so a simulated rating can never appear without the notice and the word "simulated".

## On the staging address (the hosted demonstration)
The owner authorised this on 3 Dec 2026, superseding the earlier rule that it needed Cloudflare Access first (ADR-0009). What is live at the existing public staging address:
- the 15 real places and their published facts exactly as before, plus **181 simulated, approved observations** (30 team assessments, two per place, and about 150 visitor reports) written by the real database and read by the real aggregation, filters, map and profiles; nothing is hard-coded in the pages;
- the persistent notice on every page: **"Demonstration version — real locations, simulated ratings and visitor experiences."**; every evidence line, time-of-day heading, rating source, assessments section and reports section says **simulated**; nothing is marked officially verified; no invented person is named anywhere;
- **ten places have consistent visits** (they can be found with the preference filters: Quiet, Moderate or Loud, Dim to Bright, Few to Busy people, and the secondary choices) and **five are deliberately mixed** (Eldon Square, Grainger Market, Great North Museum: Hancock, The Glasshouse, Saltwell Park: a quiet hour and a loud event among ordinary visits), which the product's strict rule correctly never matches with a narrow choice. Times of day move ratings inside each range;
- **still off or protected**: live visitor submissions (all three sending switches stay `false`; the share pages are closed and there is no Share link), the team area (deployed dark: it refuses every request until its Cloudflare Access values exist), production (untouched; `DEMO_MODE` is refused there).

How it was done, and how to undo it (all from this computer, with your own Wrangler login, never a token):
```sh
# staging.env (git-ignored): DEMO_MODE=true   -> the generated STAGING configuration only; no committed file has it
npm run staging -- deploy public --yes        # the Worker says "demonstration" first, so nothing simulated is ever unlabelled
npm run demo -- staging --yes                 # guard, backup, then load the simulated observations (safe to run again)
npm run demo -- audit                         # read-only: production must hold no simulated row; staging reports how many
npm run demo -- staging-remove --yes          # removes exactly the simulated rows (ids 20000000-0000-4000-8000-*); then set DEMO_MODE=false and deploy again
```
The load refuses unless: the database is `sensory-map-staging`, all 15 real places are there and nothing else, no genuine observation, suggestion or correction exists (genuine and simulated rows are never mixed), `DEMO_MODE=true` is set, and a backup of the database could be written first (to `.wrangler/`, git-ignored). It adds observations only: the places and their facts are never written, and nothing is left waiting in a moderation queue.

## A separate demonstration database (the full lifecycle, hosted: still blocked)
Sharing a hosted copy where invited people can **submit, review and approve** needs the team area and the sending switches, so it still needs Cloudflare Access: (1) an Access application with an Allow policy for the invited team (Zero Trust, free plan); (2) a separate D1 database `sensory-map-demo`; (3) separate Workers with `DEMO_MODE=true`; (4) `npm run demo -- reset --yes` to seed it. Until then the lifecycle (share, review, approve, suggest, correct) runs locally with `npm run demo`.

## The map in the demonstration
Locally the map is a labelled placeholder (a fixture of the Tyne, two parks and a street grid) because the MapTiler key works only on the staging address. To see the real Outdoor map under the demonstration, add `http://127.0.0.1:8787` to the key's allowed origins in MapTiler and run `DEMO_MAPTILER=1 npm run demo`; until then, the staging site shows the real map with the real places and no simulated data.
