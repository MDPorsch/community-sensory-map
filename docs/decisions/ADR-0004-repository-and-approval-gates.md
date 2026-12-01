# ADR-0004: Repository ownership, approval gates and commit identity

- **Status:** accepted · 30 Nov 2026
- **Context:** No existing repository was found for this project (`MDPorsch` has 27 repos, none related). `AGENTS.md` allows creating a private repo "under the agreed owner if authorised"; no owner was named beyond the authenticated account. GitHub Free cannot enforce branch protection on private repos (HTTP 403).
- **Decision:** Created private `MDPorsch/sensory-map` (no paid features). The baseline spec import is the only direct commit to `main`; all later work is on feature branches via PRs. Because protection is unavailable, **the owner's merge is the approval gate** and deployments are manual (`workflow_dispatch`, owner-run). Commits use the GitHub noreply address so no personal email enters history of a repo intended for charity handover.
- **Consequences:** Repo can be transferred to a charity-owned org at handover (checklist item). If the owner upgrades or makes the repo public, enable protection with required checks `check` and one approval.
