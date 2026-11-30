# 02 — Architecture and implementation

## ADR-001: selected stack
Use Cloudflare Workers Static Assets, not Pages for new projects: Cloudflare currently recommends Workers Static Assets for new static and full-stack projects; Pages is still supported. This is an explicit refinement of the previous Pages/Functions recommendation. Two deployable Workers from one monorepo, one D1 per environment. Each Worker has its own host and assets. The public Worker cannot invoke admin routes and the admin Worker is protected by Cloudflare Access on its entire hostname plus server-side JWT validation and role checks. No purchased domain. No cross-origin API calls, no browser SQL access, no database service beyond D1. TypeScript compiled by Wrangler/esbuild and a small frontend build using esbuild; HTML/CSS authored directly; no SPA framework, client router or ORM. D1 uses SQLite semantics. One codebase, shared contracts, no service-to-service network calls. If Access isn't available on the account, stop before enabling production writes; don't replace it with shared passwords. Use supported LTS Node and pinned dependencies. Optional libraries only `leaflet`, `jose` (JWT verification), `zod` (runtime validators), dev tools `typescript`, `esbuild`, `wrangler`, `vitest`, Playwright, axe. Avoid gratuitous abstractions.

```
Public browser                         Staff browser
   | HTTPS                              | HTTPS + Access OTP/IdP
   v                                    v
Public Worker (public hostname)        Admin Worker (separate hostname)
   |- static assets + SSR                |- JWT + role check before ALL routes
   |- GET public pages / summaries       |- protected HTML/JS + admin APIs
   |- POST intake (Turnstile)            |- moderation, official assessments
   |                                    |
   +-------------- D1 -----------------+
                    | private records / approved evidence
Public browser -- optional lazy tiles --> MapTiler
Public form -- token --> Public Worker -- Siteverify --> Turnstile
GitHub CI -- manual reviewed deploy --> both Workers + migrations
```

## Repository layout
```
sensory-map/
  AGENTS.md                         # retain implementation rules
  package.json / package-lock.json / tsconfig.json
  .node-version / .gitignore / .editorconfig
  apps/public/
    wrangler.jsonc                  # local/staging/prod; distinct bindings
    src/worker.ts                   # method/path router, headers, SSR
    src/routes/{pages,locations,intake,config}.ts
    src/client/{explore,filters,map,profile,contribute,suggest,theme}.ts
    assets/{styles,icons,fonts}/    # licensed local assets
    templates/                     # HTML template functions, escaped
  apps/admin/
    wrangler.jsonc
    src/worker.ts
    src/routes/{queue,locations,official,export,settings}.ts
    src/client/{queue,review,locations,assessments}.ts
    assets/ / templates/
  packages/shared/
    src/{types,validation,framework,aggregation,filtering,dates,html,http,db}.ts
    framework.json
  migrations/0001_initial.sql       # start from provided SQL, never edit applied migration
  scripts/{build,seed-local,export,verify-config}.mjs
  tests/{unit,integration,e2e,accessibility,fixtures}/
  docs/{architecture,data-dictionary,privacy,accessibility,moderation,decisions}/
  .github/workflows/{ci,deploy-staging,deploy-prod}.yml
  README.md / TECHNICAL.md / MAINTENANCE.md / CHANGELOG.md / LICENSE
```
`dist/public` and `dist/admin` are generated, ignored by Git; build each worker's `assets.directory` relative to its Wrangler config. Compile client modules to named bundles, local Leaflet images/CSS/font licenses copied, deterministic build, no inline script. Render content with escaping helpers (or a safe template library only if approved), semantic markup. Use server-rendered HTML for public list and profile pages and normal anchor navigation; no JS required to read them. Map, live search, filters, interactive form and theme are enhancements; users without JS see contact alternative for submission. Admin can require JS, but all operations keyboard accessible. Build plain CSS custom properties with light/dark/high-contrast. Do not ship admin assets in public bundle.

## Config, environments and bindings
Public Worker: `DB`, `ASSETS`, `APP_ENV`, `PUBLIC_ORIGIN`, `ADMIN_ORIGIN` (link only), `CITY_NAME`, `CITY_COUNTRY`, `CITY_TIME_ZONE`, `CITY_BOUNDS_JSON` ([west,south,east,north], validate), `PARTNER_NAME`, `SUPPORT_EMAIL`, `PRIVACY_EMAIL`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` (secret), `MAPTILER_KEY` (public), `MAP_STYLE_ID` default streets-v4, `RATE_HMAC_SECRET` (>=32 random bytes, secret), `ENABLE_CONTRIBUTIONS`, `ENABLE_SUGGESTIONS`, `ENABLE_CORRECTIONS`, `ENABLE_COMMUNITY_LOCATIONS` (all false by default). Admin Worker: DB, ASSETS, APP_ENV, ADMIN_ORIGIN, PUBLIC_ORIGIN, city config, `ACCESS_ISSUER`, `ACCESS_AUD`, `STAFF_ALLOWLIST_JSON` (private secret JSON mapping canonical email to roles array), feature flags, same map public configuration if pin placement needed. Environment schema strict; literal strings `true`/`false` parsed explicitly, not truthiness. No fallback origin to arbitrary request Host. Missing write config => 503 read-only; missing auth config => 503 protected and no access to assets/data. Missing city/branding blocks production release; local fixture config can say Example City only in local/test. Only expose whitelisted public config via `/api/v1/config`; never serialize env. Separate staging/production Workers, D1 IDs, keys, AUD, allowlists. Disable preview URLs unless intentionally protected; no live DB in previews. Use `.dev.vars.example` placeholders only; `.dev.vars*` ignored except example; `wrangler secret put` for secrets. No `remote=true` in local bindings. Local mock Turnstile/Access injection only in test harness or explicit local test mode with runtime production refusal and CI static check; never rely on env alone to bypass production auth.

Wrangler config template (agent fills real IDs and verified compatibility date; use separate config/explicit env blocks, non-inheritable bindings repeated):
```
{"name":"sensory-map","main":"src/worker.ts","compatibility_date":"YYYY-MM-DD",
 "workers_dev":true,"preview_urls":false,
 "assets":{"directory":"../../dist/public","binding":"ASSETS","run_worker_first":["/","/locations/*","/map","/contribute/*","/suggest","/correction/*","/api/*","/about","/guide","/privacy","/accessibility","/contact","/downloads/*"]},
 "d1_databases":[{"binding":"DB","database_name":"sensory-map-prod","database_id":"OWNER_SUPPLIED","migrations_dir":"../../migrations"}]}
```
Admin sets `run_worker_first:true` so every asset request passes application authentication. Public static file routing must not shadow protected/dynamic routes (test actual Wrangler semantics); no SPA fallback returning 200 for missing routes. If necessary use Worker-first only for dynamic paths and static `_headers` for security headers. SSR responses receive security headers in Worker; static assets get explicit `_headers` policy. Check exact supported Wrangler syntax in docs before deploying. GET/HEAD methods only on pages; unknown 404, wrong method 405 + Allow. Normalize trailing slash once via 308 for safe GET only; never redirect POST. All API paths exact, versioned. Keep page/assets same origin; `Access` and MapTiler connections are explicitly scoped.

## Public reads and data flow
On read, query published locations and approved observation rows within window, using bounded indexed GROUP BY (location/source/time band/category/rating) or a single joined scan + deterministic aggregation. Avoid N+1. Use shared aggregation to create list read model and profile. For list filters expose per-dimension bitmask of observed values and unknown count per source and band, not individual community records or exact dates. For each set of eligible observations, universal matching across dimensions is equivalent to requiring each active dimension's observed mask subset of permitted values and zero unknowns, provided set count >0. All-time means all observations incl unknown band; selected time excludes unknown. No raw visit notes or individual community visit data in public responses. Do not expose contributor or staff IDs. For SSR build list from same read model; embed no raw JSON in inline scripts (client fetches API). Static cached assets public immutable if content hashed, otherwise short cache. Public SSR/API read model may use Cloudflare Cache API max 60 seconds with canonical URL and no cookies, no user query/cache key poisoning; do not cache admin, writes, error responses, or preview data. Cache can be local to edge; moderation updates visible within TTL, do not promise instant worldwide. If owner requires immediate removal, set TTL 0 for public reads or disable cache and document propagation. Emergency unpublish: stop intake, disable public caching, purge where supported and verify multiple routes, do not rely only on cache.delete. No SW/offline map caching. If DB unavailable, return clear 503 on read with retry and contact; do not show fake data or old data as current. Tile failure never blocks list; allow map disabled config. Local state only theme (try/catch storage), in-memory filter state, no persisted visit drafts or sensory preference analytics.

## Resilience and limits
Pilot caps: 250 published locations, 50 accepted public submissions/day total, 10 per rate-key/day and 3 per rate-key/location/day (reasonable defaults, owner can tune); max 100 pending public items. Bounds and cap enforced server-side, not just UI. Warn staff at 70 pending; intake can be paused independently. Max 16 KiB JSON bodies (stream bounded even if no Content-Length), response lists bounded. Public list payload target <=100 KB transferred for pilot; monitor at 250 before expansion. No geocoding or tile fetching from backend. Map tiles lazy only on explicit map selection and one tile layer, no high-DPI double fetch or prefetch; max zoom 18 and restrict bounds, attribution visible. Map provider key missing or quota exhausted => render list and map-unavailable message. Worker Free and D1 free quota exhaustion can interrupt dynamic routes; maintain runbook to disable intake, inspect metrics, fix expensive query/caching, restore after reset. No paid upgrades without approval.

## Commands and operability
Agent implements root `npm run dev:public`, `dev:admin`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `test:a11y`, `db:migrate:local`, `db:seed:local`, `check` (all CI gates), `deploy:staging` and `deploy:prod` with explicit env and config. Use Wrangler local D1 persistence directory shared by both local workers, different ports 8787/8788, migrate once; tests use isolated ephemeral DB. Verify configuration via script and fail if placeholder IDs, `.dev.vars` secrets tracked, mixed env, unsupported flags, or missing required values. Use documented `wrangler d1 migrations apply DB_NAME --local/--remote --config ... --env ...` with exact correct env; never run remote command from generic test scripts. GitHub CI never needs production credentials for PRs. All external integration calls use timeouts and abort; typed error envelope and request ID, no raw exception response. Logs: route template, result code, timing and random request ID only; no raw bodies, email, JWT, IP, URL search, keys, note or stack traces in production logs. Verify platform logs/settings; document provider metadata processing. No unnecessary scheduled jobs; weekly moderation/retention tasks and backup via maintainer workflow or optional approved Cron later.
