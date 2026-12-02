# Data dictionary (P1 draft)

Authoritative schema: `migrations/0001_initial.sql` (identical to `contracts/001_initial.sql`), then `migrations/0002_venue_source.sql` (identical to `contracts/002_venue_source.sql`, see ADR-0007). Framework: `contracts/framework.json`, version **1.0** (proposed; co-design pending). This page records meaning and the facts verified on the D1 emulator; it is extended in later phases.

## Conventions
- IDs: lower-case UUID v4 from `crypto.randomUUID()`, server-generated, never reused. `request_id` is a client idempotency key only.
- Dates: strict `YYYY-MM-DD` (city-local calendar date for visits). Timestamps: UTC ISO 8601.
- Ratings: integer 1-5 or `NULL` = *not assessed* (never zero). Direction differs by dimension; 5 is not "bad" and 1 is not "good".
- `version` integers support compare-and-set; `last_operation_id` marks the winning mutation in guarded batches.

## Tables
| Table | Purpose | Notes |
|---|---|---|
| `locations` | Venue records | `status` draft/published/archived; `verification` community/official; official needs approval fields and two *different* observation ids. Publishing requires coordinates. `venue_url` (https only) and `venue_checked_on` (date), both optional, say where a place's published information came from and when it was read (migration 0002); they are never ratings |
| `observations` | One visit's ratings, community or official | Raw notes (`notes_json`, `general_note`, `facilities_json`) are **private**. `public_note` is moderator-written and only used for official visits. Official: detailed mode, known time band, assessor present, reviewer differs from assessor |
| `facilities` | Nine maintained facility facts per location | `present`/`absent`/`unknown`; absence of a row means *not confirmed*, never *absent* |
| `suggestions`, `corrections` | Public moderation inputs | Never edit live data directly; `request_id` unique |
| `moderation_log` | Append-only audit | Actor is an opaque id, `reason_code` only (no free text) |
| `rate_counters` | HMAC-bucketed abuse counters | No raw IPs; purge older than 2 days |
| `intake_settings` | Single row emergency pause | Defaults to **paused** |

## Verified behaviour (integration tests, local D1, 30 Nov 2026)
- The migration applies with 0 failures; foreign keys are enforced; `sqlite_version()` is not allowed.
- **Rating CHECKs reject** 0, 6, negatives, 3.5 and non-numeric text, but **accept `"3"` and `3.0`** because the `INTEGER` column coerces them (GAP G-05). The runtime validator is therefore the real gate against strings/floats.
- Constraint rules verified: official/community source rules, reviewer != assessor, all-null observations rejected, JSON object checks on notes/facilities, one-sided coordinates rejected, published needs coordinates, official needs approval + two distinct observations, `ON DELETE RESTRICT`, unique request ids, unique audit operations.
- `D1.batch()` is atomic: a failing statement rolls back the earlier statements in the same batch.

## Text rules (shared validator)
NFC, trimmed, length counted in code points, control characters rejected (including tab, DEL, C1, line/paragraph separators, bidi overrides/isolates), line breaks allowed only in multi-line fields, three or more blank lines collapsed. Zero-width joiners and directional marks used by real scripts are not rejected. Text is stored verbatim and escaped at the output sink.

## Fictional fixtures
`tests/fixtures/index.ts` builds eleven fictional locations against a fixed clock (`2026-11-30`, Europe/London) in open ocean coordinates: an official pair with distinct dates/bands/reviewers, a stale official site, an extreme-conflict site (`[0,2,0,0,2]`), partial/unknown quick data, a closed site, a no-data site, a site with 16 contributions, all-present/all-absent facility variants, a draft, an archived site, diacritics, pending/rejected/withdrawn records, and marker strings used by privacy-leak tests.
