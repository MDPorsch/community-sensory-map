# 07 — Product direction v2: public design and experience

Version 0.1 (draft for owner approval) | 1 December 2026 | Source: the owner's "Product Direction Change" and "Instruction precedence" of 1 December 2026, and the independent engineering review of the same date.

**Status: PROPOSED.** Nothing here is built in the application. The mobile and desktop designs are in [docs/design/v2/](../docs/design/v2/) as static prototypes with screenshots. The application's frontend is not reworked, and the map (P2c-4) is not started, until the owner approves them. All subjective design choices are **provisional** until validated with neurodivergent contributors (PD-18).

## Precedence

1. The Product Direction Change supersedes the public-facing design and UX instructions in `spec/01` (journeys), `spec/04` (design) and earlier tracking where they conflict. Where this document and `spec/04` disagree about what a visitor sees, this document wins.
2. The Independent Engineering Review stays authoritative for technical remediation, security, data integrity, business logic and regression testing.
3. Unchanged and still binding: the database and migrations, the five-level framework and its meaning, aggregation and filtering rules, official-versus-community separation, validation, security controls, moderation, the admin site's separation, the automated test suite, accessibility targets, and every rule in `AGENTS.md`. The interface becomes simpler; the engineering does not get weaker.
4. Never deploy, never incur cost, never enable public contributions, never weaken a security control, and merge only as the owner has approved.

## The product in one sentence

Help someone understand what to expect from a physical place before they visit it, with the least effort.

The public product has three actions and nothing else competing with them: **Explore** places, **Understand** a place's sensory environment, **Share** an experience.

## Conflicts between the two directives, and how each is resolved

| # | Conflict | Resolution | Needs owner approval |
|---|---|---|---|
| C1 | Review: build the Leaflet map (P2c-4) next. Precedence: redesign the public interface first and present designs for approval. | Precedence wins. The map is **deferred** until the designs are approved, then built as the homepage's map view. The review's map acceptance criteria (lazy loading, list and map in step, accessible markers, keyboard operation, attribution, graceful tile failure, mock tiles until a key exists) are **kept** as the map's requirements (PD-07). | Yes (design approval) |
| C2 | Review: *evaluate* collapsing the sensory filters on mobile only. Direction: collapse them by default **everywhere**, behind a disclosure that shows what is active. | Direction wins and is broader. Proposed in the designs; recorded as a deviation from spec/04 (DEC-018). Not permanent until approved. Search, an active-preference count, Clear, results and fully accessible controls stay available (PD-08). | **Yes** |
| C3 | Review SM-001: the evidence source and time band behind a card must be distinguishable. Direction: cards show only essentials, avoid badges and excess text. | Both kept. The card shows **one** short line saying where its words come from ("Based on 2 visits by our team" / "Based on 3 visitor reports"). Dropping it would let one contribution read as a fact and would blur official and community evidence, which the data rules forbid. When a filter changes the evidence shown, that same line says so. The technical fix for SM-001 is already in the code and independent of layout. | Yes (is the line acceptable?) |
| C4 | Spec 01/04: list first, filters visible, dense cards with address, source badge, last-observed date, three rating lines. Direction: map immediately discoverable and as accessible as the list; concise cards. | Direction wins. Home = search, a Map/List switch, optional Preferences, concise cards. List remains the no-JavaScript baseline; the map is an enhancement. | Yes |
| C4a | Spec: refuge fact always shown ("Not confirmed" when unknown). Direction: "refuge availability, where known". | Shown only where known (present, or absent). Unknown is omitted on cards and stated on the profile. It is never inferred and never shown as absent. | Yes |
| C5 | Spec 04: numbers and labels, rating tables and distributions on the profile. Direction: description first; numbers, distributions, history and method in expandable sections. | Direction wins for the lead presentation; all detail is **retained** in labelled expandable sections, so nothing is lost for people who want it. | Yes |
| C6 | Spec 04: "no gradients, shadows, glass, decoration". Direction: warm, premium, rounded, "natural venue photography where appropriate". | The restraint is kept (no animation, no auto-play, no modal on arrival, no decoration). The palette, shape and type change (PD-03/04). **Photography is not possible yet**: the schema has no image field, there is no image storage or rights process, and nothing may be scraped. A labelled photo slot is designed; it stays empty until the owner supplies licensed images and approves storage (G-28, PD-05). | Yes |
| C7 | Spec 01/04: quick (4) and detailed (8) forms with a preview. Direction: short questions, large controls, descriptive answers, skippable, voluntary extras. | Direction wins on the experience. The five levels, the eight categories, null-is-not-zero and validation are unchanged underneath. The preview becomes a gentle final "check your answers" step. Contributions stay **off** until the approvals in B-07 exist. | Yes |
| C8 | Review: product-design refinement needs approval before it is permanent. Direction: validate with neurodivergent contributors before treating preferences as final. | Consistent. Every design choice here is provisional; co-design (PD-18) is the gate that makes any of them final. | — |
| C9 | Spec 04: a three-or-more-item header with an appearance control, a separate guide page for ratings. Direction: no technical terminology, fewer controls. | Header holds three destinations. Appearance moves into the Menu/footer. "How ratings work" stays reachable from the footer and from each profile's "About this information"; it is no longer a primary destination. | Yes |

## Visual language (PD-03, PD-04)

- **Colour.** Warm ivory page (`#FBF7EE`), raised ivory surfaces, soft sage tints for icon discs and callouts, muted forest green (`#2F5D48`) for the single accent, deep green-charcoal text. Dark and high-contrast themes remain; high contrast stays black, white and yellow. Every text/background pair is tested at 4.5:1 and every control boundary or meaningful graphic at 3:1 (`tests/unit/design-tokens.test.ts`). Decorative hairlines are exempt and never carry meaning alone.
- **Type.** Atkinson Hyperlegible (already self-hosted), 18px body, generous line height, bold headings, no all-capitals.
- **Shape and space.** Rounded cards (20px), pill-shaped controls, 44px minimum targets (48px for primary), generous whitespace, one column on phones.
- **Icons.** The existing Lucide (ISC) set, always with a text label; icons are decoration, never the only signal.
- **Motion.** None decorative. No auto-play. Reduced-motion respected. No modal on arrival.
- **Avoid.** Dashboard layouts, rating tables on the first view, charts, badges beyond one source line, technical terms, more than one primary action per view.

## Screens

### Home (PD-06, PD-07, PD-08)

One short heading ("Find a place. See what to expect."), a prominent search field, a **Map | List** switch and an optional **Preferences** control. No marketing content.

- **Phone, Map view:** map with places as pins; the selected place appears as a compact card over the map. **List view:** concise cards in one column.
- **Desktop, Map view:** list rail (about 28rem) beside a large map. **List view:** a three-column card grid. The switch is kept on desktop so that someone who finds a map demanding can show only the list.
- The list is the baseline: it is server-rendered, works without JavaScript, and is never blocked by a map or tile failure. The map and the switch appear only when JavaScript and a map key are available.
- Filter state is kept in memory and shared by list and map, never in the URL or storage (as built).

### Preferences (PD-08)

Collapsed by default on every screen size. The control shows how many choices are active; active choices are also shown as removable tags and can be cleared with one action. Opened, it asks in plain words ("Show places that suit you") and offers three groups per characteristic with **equal visual weight**: Sound *Hushed · Moderate · Lively*, Light *Soft · Even · Bright*, Crowds *Few people · Some people · Busy*, plus *A quiet space is available*. Someone seeking stimulation and someone avoiding it use the same controls. "More preferences" holds smell, what there is to see, time of day, where the information comes from, facilities and place type.

The three groups map onto the five levels (1–2, 3, 4–5) and use the existing filter engine unchanged. Advanced users keep every five-level choice under "More preferences" if the owner wants it.

### Place card (PD-09)

Name; type; up to three descriptive lines in a fixed order (sound, light, crowds) so that cards can be compared at a glance; refuge availability where known; one muted "based on" line; one link to the profile (the whole card is the target). No address, no scores, no badges, no dates. A temporarily closed place says so in one line.

### Place profile (PD-10, PD-11, PD-12)

1. **What to expect** first: the moderator-written summary where one exists, otherwise short hedged sentences generated from the data. Then the "based on" line and, where known, a quiet-space callout.
2. **Six characteristics** as spacious tiles (sound, light, crowds, smell, what there is to see, ease of leaving), each with an icon and a descriptive phrase.
3. **One** primary action, **Share your experience**, beside the photo slot on desktop and after the tiles on phones. "Suggest a correction" is a quiet link.
4. **Expandable sections**, closed by default: *Scores and ratings*, *How it varies through the day*, *Visits and assessments*, *Facilities and access*, *About this information* (method, sources and limits, and a link to How ratings work). Numbers, distributions, the five-level scale, assessment history and methodology live here and nowhere in the lead.
5. A short statement that the page describes recorded visits, not guarantees.

### Share an experience (PD-13)

One short question at a time with large selection tiles and descriptive answers ("Quiet — low-volume conversation possible"), a progress indicator, **Skip this question** on every question, and optional extra detail at the end. The answers still map to the five levels; skipped questions are saved as null, never as zero. No account, no clinical or disability information (PR-01). Contributions remain **disabled** until the partner, ethics and privacy approvals exist (B-07); the flow is designed now and built after approval.

## Language rules (PD-14, PD-15)

- Describe, do not score. No numbers or "of 5" in any lead, card or tile. Numbers appear only inside the expandable detail.
- The verb carries how much we know. *Assessed as quiet* (a structured staff assessment), *Usually quiet* (five or more visitor reports), *Seemed quiet* (fewer than five). Limited evidence is never worded as a guaranteed condition. When the evidence spans more than one level, say it **varies** instead of choosing.
- One source at a time. Official assessments and community reports are never blended, and the page always says which one it is describing.
- A dimension nobody has assessed produces no phrase at all.
- Avoid technical terms (framework, rubric, ordinal, median, distribution, evidence set) outside the expandable detail.
- Neutral between seeking and avoiding: no word implies that quiet is "good" or loud is "bad".

`packages/shared/src/plain.ts` implements these rules and `tests/unit/plain.test.ts` enforces them (no digits, no absolutes, one source, never more than three lines on a card, nothing invented). The wording is a **proposal**, to be tested with contributors.

## What is retained (PD-16, PD-17)

Backend architecture, database, security controls, moderation, validation, rating and aggregation algorithms, the filter engine, the read model and its reconciliation, the admin site's separation and the whole automated test suite. Existing public components are reused where the design allows (icon set, layout, theme, escaping, menu, enhancement and recovery patterns). Replaced: page templates for explore, card and profile; the stylesheet's palette and component styles; copy.

## Technical consequences worth knowing

- **List payload.** One card is about 7.7 KB of JSON today because it carries every evidence summary for filtering. At 250 places that is about 1.9 MB uncompressed against the spec's 100 KB list-payload cap (AR-24). The simpler card in this design needs far less (three phrases and the filter masks), which makes a slimmer read model the natural moment to meet the cap (G-27).
- **Free-tier headroom.** Windowing the database read (SM-005) cut rows read 3 to 9 times, but at the 250-place ceiling a single list view still reads about 11,000 to 20,000 rows and aggregates about 12 to 20 ms of data in Node. Cloudflare's free plan allows 5 million rows read per day and 10 ms of CPU per request. A short edge cache or SQL-side aggregation is needed before the pilot ceiling (G-26).

## Acceptance

- **The ultimate test (PD-01):** a first-time visitor finds a place and understands its sensory environment within seconds, without instruction. This is a human test and is never marked done by automation. Proposed protocol: five or more neurodivergent participants on their own phones, task "find somewhere near X and tell me what it would be like", record time to first correct statement and any point of confusion, with an observer and consent, run with the partner. Recorded in `docs/OWNER_GATES.md`.
- Automated gates in force: WCAG 2.2 A/AA axe checks in every appearance on every route and new state, reflow at 320px, text-spacing override, keyboard order and focus visibility, 44px targets, no-JavaScript baseline, forced colours, reduced motion, contrast arithmetic for every token pair.
- Human gates in force: screen-reader testing, real devices, co-design with neurodivergent contributors, and the formal accessibility audit (B-08, B-09). No claim of WCAG conformance is made.

## Requirement IDs

`PD-01` to `PD-20` in [REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md). Requirements in `spec/01` and `spec/04` that this document replaces are marked **Superseded** there, with the replacing `PD-` id.

## Decisions needed from the owner

1. Approve (or change) the designs in `docs/design/v2/`: home map and list, preferences, profile, share flow, in light, dark and high contrast.
2. Preferences collapsed **everywhere** by default (C2). Permanent deviation from spec/04, or revert?
3. Keep the single "based on" line (C3)? It is the smallest honest form of the official/community distinction.
4. Cards always show sound, light and crowds in that order (fixed, for comparison), or show whichever three stand out for each place?
5. Which wording to put in front of contributors first (the phrases in `plain.ts`)?
6. Photography: supply licensed images and approve a storage approach (needs a schema decision), or ship without photos?
7. Who the neurodivergent contributors will be and when co-design can happen.
