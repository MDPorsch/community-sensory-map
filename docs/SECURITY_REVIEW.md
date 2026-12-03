# Security regression review (staging readiness)

Scope: the code on `main` plus this branch, reviewed on 2 Dec 2026 against `spec/05-security.md`. Method: reading every place untrusted input reaches a sink, targeted searches, and tests that run the **real Workers** the way staging and production run them. **Not covered:** the live Cloudflare Access and Turnstile services end to end, the workers.dev hostname behaviour, and Cloudflare account security: those need the deployed staging site (see [STAGING.md](STAGING.md)). This is a review by the author of the code, not an independent audit.

## Result

No critical or high finding open. Three defects found and **fixed** in this pass; the rest hold.

| Area | Finding | State |
|---|---|---|
| Sharing without a person check | Outside local, a visitor form could render in test-double mode if the Turnstile site key was missing | **Fixed:** without a real site key the three visitor forms are forced off whatever the flags say; tested (`config.test.ts`, `isolation.test.ts`) |
| Turnstile | The answer's hostname and form (action) were not checked, and the visitor's address was sent to Cloudflare | **Fixed:** both checked, address not sent (`turnstile.test.ts`) |
| Secrets in logs | Wrangler writes the output of `turnstile widget create` (which contains the secret) to its own log file | **Fixed:** that one command logs to a private temp folder deleted straight after; the one log that had recorded the staging secret was deleted; the secret appears in no repository file or scratch file |
| Cross-site scripting | Every value reaches HTML through the escaping template; `raw()` is used only for constant markup (audited, every use); no `innerHTML`, `eval`, inline script; strict CSP with no wildcards; staff-written and visitor-written text is escaped and shown as text | Holds (`html-canonical.test.ts`, axe and hostile-markup e2e) |
| SQL injection | Every user value is a bound parameter; interpolated SQL fragments are code constants (audited: table and column lists, fixed clauses) | Holds |
| CSRF and cross-origin | Every change needs the exact origin and JSON; no CORS; no state change on GET; staff answers `no-store` | Holds (`admin-auth.test.ts`, `requests.test.ts`) |
| Authentication | Tokens verified by the Worker: issuer, audience, RS256 only, expiry, subject, allowlisted email; forged, expired, wrong-key and algorithm-confusion tokens refused; no preview sign-in or test key outside local and test | Holds (`admin-auth.test.ts`, `isolation.test.ts`) |
| Authorisation | Roles checked on every route and every page; assessors see only their own pending assessments; a person cannot approve their own assessment or make a place official from their own assessment | Holds (`admin-moderation.test.ts`, `staff.spec.ts`) |
| Integrity under concurrency | Every change is one atomic batch with a version check; the audit row exists only for the winner; two reviewers racing give one winner | Holds (`admin-moderation.test.ts`) |
| Stale public data | Every kind of staff change shows on the next public request in every Worker process | Holds (`cache-invalidation.test.ts`) |
| Abuse limits | Daily caps per site, per person, per person and place; pending limit; pause; 16 KiB bodies; idempotency; no IP stored (only a keyed hash) | Holds (`intake.test.ts`, `requests.test.ts`) |
| Data leaving | Public export and public APIs carry no private notes, staff ids, hashes or audit; CSV formulas neutralised | Holds (`admin-moderation.test.ts`) |
| Dependencies | `npm audit --audit-level=high`: 0 vulnerabilities (2 Dec 2026); versions pinned; CI actions pinned by SHA | Holds |
| Environment separation | Staging and production configuration carry no test setting and no secret; flags `false`; staging tooling has no path to production | Holds (`isolation.test.ts`, `staging-guards.test.ts`) |

## Residual risks and what closes them

1. **A forged request that reaches the team-area Worker directly on its workers.dev address** (bypassing Access) is turned away by the Worker's own token check, and `npm run check:staging` asserts it on the deployed site. Closed once staging is deployed and the check run.
2. **Real Turnstile tokens** have not been seen by our verifier: one manual send on staging closes it.
3. **Staff list as a secret** holds personal emails: set only through `npm run staging -- secrets`, from a file outside the repository.
4. **A browser map key is visible to visitors by design;** it is restricted to the site address in MapTiler (`npm run check:maptiler` proves it).
5. **No independent review.** Before any public launch: an independent security review, and rotating every staging credential rather than reusing it.

## Local session token exposure (2 Dec 2026): what it was, what was done, what is left

**What happened.** While checking for leftover test processes the agent ran `pgrep -fl <name>`. On macOS that prints each matching process's command line **and environment**, and every process started from a Claude Code session inherits that session's local messaging token (`CLAUDE_CODE_MESSAGING_TOKEN`). The token therefore appeared once in a tool result, in the session transcript on this computer. It is not a Cloudflare, MapTiler, Turnstile or GitHub credential, and none of those was in the listing.

**What the token is.** A random, session-scoped value the Claude Code harness uses to message between the main session and its sub-agents on this machine. It is created when a session starts and is not issued by any service the project uses. It cannot be revoked or rotated from inside the session (there is no command for it).

**Checked.** The token is not in the repository working tree or its git history (searched by value, file names only). No project file or log was written with it.

**Done.**
- A project guard (`.claude/settings.json` with `.claude/hooks/no-process-env-dump.sh`) now refuses, before they run, Bash commands that print process or shell environments: `pgrep` with `-l`/`-a`, `ps` with `-E`, `eww`/`ww` or `-o args|command`, `printenv`, a bare `env`, `set`, `export -p`, `declare -x`, `/proc/*/environ`, `kern.procargs`. `npm run proc [name]` is the safe alternative (names, ids, CPU and age only). `tests/unit/claude-guard.test.ts` proves what is refused and what stays allowed (32 cases).
- The staging tooling already keeps secrets out of arguments and environments of child processes it reports (secrets travel on standard input; see the Turnstile and Keychain notes above).

**Left for the owner (cannot be done from the session).** Restart the Claude Code session after this work: a new session has a new token, which retires the exposed one. Optionally remove the session transcript for 2 Dec 2026 (`~/.claude/projects/-Users-md/*.jsonl`), which holds the old value.

**Also noticed.** Wrangler prints the staging Worker's plain-text variables (including the MapTiler key and the project mailbox) in its deploy output. They are public by design and were never written to the repository; the deploy output is not captured to a file by the tooling.
