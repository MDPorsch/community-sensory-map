# Community Sensory Map — implementation mandate
Version 1.0 | 30 November 2026 | Status: proposed implementation baseline; not a deployed application

You are the lead engineer responsible for delivering a complete, maintainable, accessibility-first community sensory map for a zero-budget charity/student pilot. Read this entire package before writing code. The owner has granted GitHub access, not authority to spend money, publish unapproved data, create accounts in their name, or silently change scope.

## Read order and authority
1. `spec/01-product.md` — scope, workflows, content rules, release gates.
2. `spec/02-architecture.md` — technology, repository, runtime, operations.
3. `contracts/001_initial.sql`, `contracts/framework.json`, `spec/03-data-api.md` — authoritative database and API contracts.
4. `spec/04-design.md` — visual design, every page, responsive behaviour and accessibility.
5. `spec/05-security.md` — trust boundaries, privacy, moderation and abuse controls.
6. `spec/06-testing-delivery.md` — milestones, tests, deployment and handover.
7. `OWNER_SETUP.md` — external account provisioning and unresolved decisions. `REFERENCES.md` contains the verified documentation and PMP provenance.

The original PMP specified a static site, two visits, eight dimensions, 10–15 verified sites, 10 weeks plus 2 contingency, £0 and WCAG 2.2 AA. The owner has requested a community-powered variant. Treat the revised design as proposed change control, not as existing partner approval. Preserve the assessment quality gate for official profiles. Community-only publication and public submission require explicit partner/ethics/privacy approval; until then disable them in production. Never use the example data as actual venue information.

## Non-negotiable engineering rules
- Deliver working software, not just mockups, TODO screens or scaffold. Complete each phase with tests and a short commit report; do not mark anything tested without executing it.
- Use the specified simple stack. No React/Next/Django, ORM, microservices, Redis, paid APIs, public accounts, geocoding, AI inference, live crowd predictions, tracking or external analytics. No unnecessary infrastructure or dependencies. The two Workers are two trust boundaries sharing one database, not a distributed service architecture.
- Inspect existing GitHub repo before making changes; if empty, create a private repo under the agreed owner if authorised. Never overwrite existing work. Work in feature branches, open PRs, protect main where supported. No force push or destructive remote migrations. No production deployment until explicit release approval. If branch protection is unavailable on the chosen GitHub plan, document manual approval and use manual deployment gates.
- Use a current supported Node LTS (22 or 24 after verifying Wrangler compatibility), TypeScript strict mode, vanilla HTML/CSS/TypeScript, Leaflet and Cloudflare Workers Static Assets + D1. Pin exact direct versions, lockfile, actions by commit SHA, and compatibility date. Document selected versions and why. No invented package versions.
- Do not expose secrets, raw observations, rejected content, reviewer identities or private configuration in browser bundles, URLs, logs, issue bodies or repository history. No live keys in test fixtures. Use a local fake integration only in tests; production cannot bypass authentication or CAPTCHA.
- Implement accessibility with semantic HTML first. The design in this package is the baseline, not proof of conformance. Test manually with humans and assistive technology. Do not claim WCAG conformance before the formal audit.
- Fail closed on missing configuration for write/admin routes; public browse should remain usable in read-only mode. External provider failure must not remove the accessible list. Never enable paid features or add payment details without owner approval.
- Record deviations in `docs/decisions/ADR-*.md`; stop only for externally gated decisions or credentials. Continue locally with clearly labelled fictional fixtures. Do not silently substitute providers or alter the schema/contract.

## Execution order
P0 inspect repo, produce implementation plan and gap log; P1 baseline + local database + fixtures; P2 accessible public read experience; P3 submission flows and validation; P4 admin auth, moderation, official assessment; P5 aggregation, backup, privacy and resilience; P6 automated/manual QA, staging and handover. See acceptance criteria in spec/06. Build the public read experience first so it remains deliverable even if community scope is not approved.

Required final repo outputs: working source, migration history, reproducible setup, passing tests, CI, deployment runbook, MAINTENANCE.md written for a non-developer, privacy/accessibility drafts with real owner contacts supplied, data dictionary, framework version, test evidence, known limitations, handover checklist and demo instructions. Include a release note with Git commit, deployed URLs if actually deployed, environment flags, database schema version, open defects and every test result. Do not invent a production URL.
