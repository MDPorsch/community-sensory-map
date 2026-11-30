# ADR-0005: Two extra dev dependencies; Workers types generated, not installed

- **Status:** accepted · 30 Nov 2026
- **Context:** `spec/02` allows only `leaflet`, `jose`, `zod` and dev tools `typescript`, `esbuild`, `wrangler`, `vitest`, Playwright and axe. The spec also requires a ≥85 % coverage target on shared logic and strict TypeScript for Node-based scripts and tests.
- **Decision:** Add `@vitest/coverage-v8@5.1.2` (same version as `vitest`) and `@types/node@24.19.4` (matches the pinned Node major) as **dev-only** dependencies. Do not add `@cloudflare/workers-types`: `wrangler types` generates runtime types for the exact pinned workerd into git-ignored `worker-configuration.d.ts` during `npm run typecheck`.
- **Consequences:** Neither package ships to browsers or Workers. `npm audit --audit-level=high` runs in CI. Remove `@types/node` if scripts/tests are later written without Node APIs.
