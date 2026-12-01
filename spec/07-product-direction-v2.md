# 07 — Product direction v2: public design and experience

Version 1.0 | 1 December 2026 | **Approved in principle by the owner on 1 December 2026, subject to the refinements below and to co-design and accessibility validation.** Every subjective choice (wording, layout details, the shape of the sharing form) stays **provisional** until neurodivergent contributors have reviewed it. Automated accessibility tests are not evidence that the experience is cognitively accessible or WCAG conformant.

## Precedence

This document supersedes `spec/01` (visitor journeys) and `spec/04` (public design) where they conflict; it carries the `PD-` requirements. The database, framework, aggregation and filtering rules, official/community separation, validation, security controls, moderation, the admin separation and the test suite are unchanged. Never deploy, never incur cost, never enable public contributions in production, never publish unapproved data.

## The product

Help neurodivergent people understand what to expect from a physical place before visiting, with the least cognitive and sensory effort. Three actions: **Explore**, **Understand**, **Share**. Engineering complexity, feature count and requirement counts must never become interface complexity.

## Decisions (owner, 1 December 2026)

| Area | Decision |
|---|---|
| Home | Opens straight into the product: a short heading, a prominent search, **Map | List**, an optional **Preferences** control, an immediately discoverable interactive map and concise cards. The server-rendered list stays as the JavaScript-free fallback and is independently selectable. No landing page, promotion or instructions |
| Preferences | Collapsed by default on every screen size; an active-choice count and one **Clear** action; advanced choices behind "More preferences"; higher and lower preferences offered with equal weight (Quiet · Moderate · Loud, Dim · Moderate brightness · Bright, Few people · Some people · Busy) |
| Cards | Name, type, Sound · Lighting · Crowds in that fixed order, quiet space where known, **one** evidence line, a clear action. One contextual note is allowed when recorded evidence shows something significant (unpredictable sounds, flickering or glaring light, strong smells, hard to leave). Unknown is never shown as absence or good news ("No sound information yet") |
| Wording | Plain, literal, neutral: *Recorded as quiet* (our team), *Often reported as quiet* (five or more visitor reports), *Reported as quiet* (fewer), *Sound varies* when the recorded range spans bands, *Moderate brightness*, *Visual activity*. Provisional. A few observations never read as a guarantee |
| Profile | Concise **What to expect** first; spacious tiles with icons and words for **all eight** characteristics; significant things in a "Worth knowing" callout so no rating has to be read; recency, uncertainty and source in plain sentences; scores, distributions, visit history and method inside collapsed sections; one primary action |
| Photography | Deferred. No stock photography, no AI-generated imagery, no empty placeholders, no new storage or paid resources. The layout can take a photograph later without redesign |
| Sharing | Quick, optional, welcoming. The one-question-at-a-time flow was compared with a compact form (below) and the **compact form** was built: four short skippable questions, when and what time of day with defaults ready, and an optional "Add more details". Framework, visit context, null handling, moderation and validation unchanged. Built, but **switched off in production** until the partner, ethics and privacy approvals exist |
| Weather | Required when the assessed visit was outdoors or partly outdoors, declared by the assessor for that visit (`environment`), not decided by the place category. Indoor visits do not require it |
| Technical | Lightweight list read model (separate from the detailed profile), a public read cache of at most 60 seconds, query optimisation, never any private or pending data in a public response |
| Visual | Warm ivory, soft sage, muted forest green; light, dark and high contrast; low density; no dashboard aesthetics, badges, charts or statistics |

## One question at a time, or a compact form?

| | One question at a time | Compact form (built) |
|---|---|---|
| Effort | Four screens plus context, each a page change | One screen; answer what you like, press Send |
| Cognitive load | Very low per screen, but a long path and no overview | Four short questions visible together; every one skippable; nothing forced |
| Errors | A mistake means going back through steps | Everything visible and editable until Send |
| Keyboard and screen reader | More page changes and focus moves | One form, one tab order |
| Works with slow or lost connections | State must be carried between steps | One request, safe to retry |
| Risk | Feels long to people who want to be brief | Four questions at once may feel like a lot to some |

Neither is proven better for these users; this is a co-design question. The compact form is the lower-effort, lower-risk default, and the progressive disclosure ("Add more details") keeps the extra questions out of the way.

## Language rules

Describe, do not score: no number or "of 5" outside the collapsed detail. The verb carries how much is known. One source at a time. A characteristic nobody has recorded says so. Neutral between seeking and avoiding. Implemented in `packages/shared/src/plain.ts` and enforced by `tests/unit/plain.test.ts`.

## Acceptance

The ultimate test is whether intended users can independently use the product, understand the information and feel comfortable with it (PD-01, human). A first-time visitor should find a place and understand its sensory environment within seconds without instruction: to be measured with neurodivergent participants arranged through the project team and the partner. Until then, subjective design choices stay provisional.

## Requirement IDs

`PD-01` to `PD-24` in [REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md).
