# ADR-0006: Product direction v2 and the order of work

Date: 1 December 2026 | Status: proposed (design approval pending) | Decider: the owner (direction), the agent (this record)

## Context

On 1 December 2026 the owner issued three instructions together: an independent engineering review (five technical findings, a design refinement and "proceed with P2c-4, the map"), a Product Direction Change (a calmer, simpler, map-first public product for neurodivergent people, superseding conflicting public-facing UX instructions), and an instruction on precedence and order.

The two directives conflict in places (the map should be built next, but the interface must be redesigned and approved first; filters collapsed on mobile only, or everywhere; cards should show essentials only, but the evidence source must be distinguishable).

## Decision

1. **Precedence.** The Product Direction Change wins on anything a visitor sees. The review wins on technical remediation, security, data integrity, business logic and regression tests. The conflicts and their resolutions are tabulated in [spec/07](../../spec/07-product-direction-v2.md).
2. **Order of work** (the owner's): resolve the applicable technical findings; update the product and design specifications; redesign and **present mobile and desktop designs for approval**; only then rework the frontend and build the map.
3. **The map (P2c-4) is deferred** until the designs are approved, and is then built as the homepage map view. All of the review's map criteria are kept.
4. **Nothing working is thrown away.** Backend, database, security controls, tests, filter engine, read model reconciliation, theme, escaping and icons are reused. Only templates, the palette and copy change.
5. **Everything subjective is provisional** until validated with neurodivergent contributors. Wording, the collapsed-preferences deviation and the three-line card are proposals.
6. **Specifications.** `spec/07-product-direction-v2.md` is added and carries the supersession table. `spec/04` and `spec/01` are not rewritten, so the supplied package stays intact and diffable; `spec/04` gets a pointer at the top. Superseded requirements stay in the traceability matrix with the replacing `PD-` id.

## Consequences

- One additional decision from the owner is on the critical path: approval of the designs (B-15). Until then the agent continues only with work that does not depend on the visual design (technical remediation, the measurement and read-model findings, documentation).
- The map starts later but is built once, in the right place.
- Two technical findings surfaced while measuring are carried into the design phase rather than solved ahead of it: the free-tier CPU and row headroom at 250 places (G-26) and the list payload against the 100 KB cap (G-27). A simpler card read model resolves both.

## Alternatives considered

- Build the map now as the review asks: rejected, it would have been built into a layout the owner has said is wrong.
- Rewrite `spec/04` in place: rejected, it loses provenance and makes the owner's change harder to review.
- Adopt the new design directly in the application: rejected, the owner asked for designs to approve first.
