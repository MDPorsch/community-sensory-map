# Community Sensory Map

Accessibility-first community sensory map for a zero-budget charity/student pilot: Cloudflare Workers (Static Assets) + D1, vanilla TypeScript/HTML/CSS, Leaflet. **Proposed baseline — not deployed, not approved, no real data.** All example data is fictional.

> Status: public experience built to the owner's v2 direction (Explore with an interactive map, collapsed preferences and concise cards; Understand with plain-language profiles; Share, switched off in production). The admin Worker is a fail-closed scaffold until P4. **Try it: `npm run preview`.** This repository is **public**: never commit real data, keys or staff identities. See [implementation plan](IMPLEMENTATION_PLAN.md), [gap log](docs/plan/GAP_LOG.md) and [what only the owner can provide](docs/OWNER_GATES.md).

## Requirements

- Node **24.23.0** (see `.node-version`; ADR-0001). Node 26 is not used.
- npm 11 (ships with Node 24).

## Setup

```sh
npm ci --ignore-scripts      # install scripts are not needed
npm run db:migrate:local     # applies migrations/ to a local D1 in .wrangler/state
npm run db:seed:local        # loads FICTIONAL fixtures (idempotent)
npm run check                # all gates: verify-config, lint, typecheck, unit, integration
```

| Command | What it does |
|---|---|
| `npm run preview` | **One usable interactive preview**: the real Worker, local only, fictional places, a placeholder map, sharing switched on for this server only. Open the printed address exactly (127.0.0.1, not localhost); Ctrl+C stops it and deletes its data |
| `npm run check` | Every automated gate below, in order |
| `npm run verify-config` | Structural checks on both `wrangler.jsonc` files and contract copies. `node scripts/verify-config.mjs --deploy <staging\|production>` additionally refuses placeholders |
| `npm run lint` | Project rules: no HTML sinks/eval/`SELECT *`, exact pins, SHA-pinned actions, secret tripwire, invisible characters |
| `npm run typecheck` | Generates Workers types (`wrangler types`, git-ignored) then `tsc` strict for every package |
| `npm test` | Unit tests (pure shared logic, lint and config rules) |
| `npm run test:integration` | D1 constraint/atomicity tests (in-memory) and route-level tests against real `wrangler dev` instances on random ports with temp databases |
| `npm run test:coverage` | Unit tests with V8 coverage over `packages/shared` |
| `npm run build` | Copies static assets and bundles browser TypeScript into `dist/` (generated, git-ignored) |
| `npm run db:migrate:local` / `db:seed:local` | Local-only; refuse remote flags, `APP_ENV` other than local/test, and any Cloudflare credentials in the environment |

Run the public site locally: `npm run db:migrate:local && npm run db:seed:local && npm run dev:public`, then open http://localhost:8787 (fictional data, map off, no contacts configured). `npm run dev:admin` uses port 8788 (still a 503 scaffold). Both share `.wrangler/state`.

## Layout

```
contracts/          authoritative SQL + framework (imported unmodified from the engineering package)
migrations/         0001_initial.sql (byte-identical to the contract; never edit an applied migration)
packages/shared/    pure logic: framework, dates, validation, aggregation, filtering, html, canonical hash
apps/public/        public Worker (P2+)      apps/admin/   admin Worker behind Cloudflare Access (P4+)
scripts/            db-local, lint, verify-config (+ tested rule modules in scripts/lib)
tests/              unit, integration (and e2e/accessibility from P2), fictional fixtures
docs/               plan, gap log, owner gates, ADRs, data dictionary, phase reports
spec/               the supplied engineering specification (baseline, unmodified)
```

## Safety defaults

- Every `ENABLE_*` feature flag is `"false"` and `intake_settings.paused` is `1`: public contributions are off until the owner approves and enables them.
- No secrets in the repository. `.dev.vars` is git-ignored; only `.dev.vars.example` (placeholders) is tracked.
- Nothing here deploys anything. Deployment is manual and owner-approved (ADR-0004); CI uses no credentials.

## Troubleshooting

- *`wrangler` complains an assets directory is missing* — `npm run db:migrate:local` creates `dist/public` and `dist/admin`.
- *Local DB looks stale* — `node scripts/db-local.mjs reset` deletes only `.wrangler/state`, then migrates and seeds again.
- *Refusing to run: `CLOUDFLARE_API_TOKEN` is set* — unset Cloudflare variables in the shell; local tasks must never be able to reach a real account.
