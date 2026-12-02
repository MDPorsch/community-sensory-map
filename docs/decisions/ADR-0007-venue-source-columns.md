# ADR-0007: Real pilot places, and two optional columns for where their information came from

Date: 2 December 2026 | Status: accepted | Decider: the owner (chose the option below on 2 December 2026), the agent (this record)

## Context

The owner replaced the fifteen fictional staging places with fifteen real places in Newcastle upon Tyne and Gateshead, to show the product to neurodivergent contributors and prospective charity partners. The brief was explicit about integrity: venue-published information must stay distinguishable from our own framework observations; nothing may be turned into a rating; nothing may be marked officially verified; and "if the current schema cannot distinguish sourced from assessed information, propose the smallest appropriate solution before modifying the data model".

The schema could already store the facts themselves (facility statuses, details and dates, the quiet-space status and note, a short summary), and an unassessed place already has no observations. What it could not do was say *where* a place's published information came from or *when* it was read, or link to the venue. The profile also said "Facilities are checked by the project team", which would be untrue for facts taken from a venue's own page.

## Options put to the owner

1. **Two optional columns on `locations`** (recommended; chosen).
2. No schema change: fixed wording and a plain-text date in the summary, no clickable link.
3. A `place_sources` table with one row per sourced fact: the most traceable, and the largest change.

## Decision

- Migration `0002_venue_source.sql` (identical copy in `contracts/002_venue_source.sql`) adds `venue_url` (https only, at most 300 characters, no spaces or markup characters) and `venue_checked_on` (a real `YYYY-MM-DD` date), both nullable, with CHECK constraints. It is additive: no existing row, query or test changes meaning, and fictional and test places leave both empty.
- The profile shows one quiet line under the name: "Information from the venue, checked <date> · The venue's own page". Where we link a venue page we could not read, only the link is shown (no date, no claim). The facilities intro and "About this information" use venue wording only when a read date exists; otherwise they are unchanged.
- Per-fact source URLs are not stored in the database. They live in `scripts/lib/pilot-places.ts` and the generated `docs/PILOT_PLACES.md`, which a test keeps in step.
- Real places are published as **community** places with no observations, suggestions, corrections, approvals or staff identities. `operational_status` is `unknown` (no closure is invented, and "open" is not claimed). A fact the venue did not publish stays `unknown`, never `absent`.
- A place with nothing assessed shows one calm "Not yet assessed" line instead of three or eight "No ... information yet" lines (cards fold them away; the profile does not draw the tiles). The wording of the individual lines is unchanged and still appears when only some information exists.
- The fictional dataset is kept apart (`scripts/lib/fictional-dataset.ts`) for local rehearsals; the staging command can only load the real set (`seed`), or replace what an earlier seed wrote (`reseed`, refused if any visitor, staff or hand-made work exists).

## Consequences

- One forward migration is applied to the staging database only. Production is untouched.
- The admin team area does not yet edit the two columns (no new feature was requested); staff changes to a place leave them as they are.
- Cards carry no venue label (the list read model is deliberately lightweight); the profile does. If testers find a card's "Quiet space available" ambiguous, the list model can carry a one-bit flag later.
- Three venue pages refused automated reading (HTTP 403). Those places carry only their identity and a link until a person reads the page and adds the facts.
