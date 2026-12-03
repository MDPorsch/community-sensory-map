# The demonstration: real places, simulated observations

For showing the finished product to a project team. It uses the REAL stack (the public Worker, the team-area Worker, the real database, rating framework, aggregation, filters, validation and moderation) on the 15 real pilot places, with **simulated** sensory evidence so every screen has something to show. **It runs on your computer only, until Cloudflare Access protects a hosted copy** (see "Hosting it").

## Run it
```sh
npm run demo            # about 30 seconds; Ctrl+C stops it and deletes everything
```
It prints two addresses: the public site (`http://127.0.0.1:8787`) and the team area (`http://127.0.0.1:8788`, choose a made-up staff member on the sign-in page). Open exactly those addresses.

## What is simulated, and how you can tell
- **30 structured assessments** (two at each place, on different days, at different times, by different made-up assessors, reviewed by a different made-up reviewer) and about **150 approved visitor reports**, in very different amounts per place (3 to 20), covering all eight characteristics, all times of day, different weather and conditions, and some sharp disagreements (an event, a school group, a quiet hour). About **10 contributions wait for review**, plus **3 suggestions** and **3 correction requests**. Generated deterministically (`scripts/lib/demo-evidence.ts`): the same demonstration every time.
- Everything is computed by the real code: nothing is hard-coded in the pages.
- **Never genuine, never official.** Every place stays community-labelled (the structured assessments use the framework's `official` evidence source because that is what an assessor's visit is called, but no place is marked officially verified). Every page says **"Demonstration. Real places, simulated sensory observations."** (team area too), and the evidence lines say "Based on 8 simulated visitor reports" / "simulated assessments". Rows are tagged: ids `20000000-0000-4000-8000-*`, request ids `demo-seed-*`, staff ids `demo-*`.
- The venues' own published information (summaries, quiet spaces, facilities, links, photographs) is real and separate: it is exactly what the staging site shows (`docs/PILOT_PLACES.md`).

## Try the whole lifecycle (about five minutes)
1. **Explore**: search ("library"), open Preferences and choose Quiet under Sound, choose a pin (it previews under the map on a phone and over it on a desktop), switch to List.
2. **Understand**: open Eldon Square (many conflicting reports) and Shipley Art Gallery (few, calm). See "How it feels", "By time of day", the quiet space and Good to know.
3. **Share**: on a place, Share your experience, answer one or two questions, Send. You get a reference and the three steps.
4. **Review** (team area, as the reviewer): To check shows the queue with your new item; open it, approve it. It is on the public page immediately (reload the place).
5. **Suggest** a place and **report a problem** on a place; both appear under To check for a person to read; nothing changes until they do.
6. **Reset**: stop and start `npm run demo` (local), or `npm run demo -- reset --yes` for a hosted demonstration database.

## Safe by construction
- **Production can never have demonstration switched on**: both Workers refuse `DEMO_MODE=true` when `APP_ENV=production` (tested), and no committed deployment configuration contains `DEMO_MODE`.
- **The staging command cannot load it**: `scripts/staging.ts` has no reference to demonstration code (tested); the staging database holds only the real places. `npm run demo -- audit` is a read-only check that the staging (and production, when it exists) databases hold no demonstration row.
- **The reset only works on a demonstration database**: it refuses unless the database is named `sensory-map-demo`, carries the demonstration marker, and holds nothing but the 15 real places; it deletes children before parents, never touches the schema or the intake switch, and records that it happened. The real places' facts are not lost either way: they are in code and regenerate (`pilotSeedSql`).
- **Local only until protected**: simulated ratings are not published on any public address. `npm run demo -- plan` prints what hosting needs.

## Hosting it (blocked: needs Cloudflare Access)
Needed, in order: (1) a Cloudflare Access application on the demonstration address with an Allow policy for the invited team (Zero Trust, free plan; the owner has deferred this); (2) a separate D1 database `sensory-map-demo`; (3) a separate public Worker and team-area Worker with `DEMO_MODE=true`, behind that Access application, not indexed; (4) `npm run demo -- reset --yes` to seed it. Invited team members then use the real forms (Turnstile in managed mode, and the sending switches on for that deployment only). None of this exists yet, and nothing simulated is on the public staging site.

## The map in the demonstration
Locally the map is a labelled placeholder (a fixture of the Tyne, two parks and a street grid) because the MapTiler key works only on the staging address. To see the real Outdoor map under the demonstration, add `http://127.0.0.1:8787` to the key's allowed origins in MapTiler and run `DEMO_MAPTILER=1 npm run demo`; until then, the staging site shows the real map with the real places and no simulated data.
