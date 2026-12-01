# ADR-0003: TypeScript 7.0.2 and a project-specific lint script instead of ESLint

- **Status:** accepted · 30 Nov 2026
- **Context:** `typescript-eslint@8.74.0` supports TypeScript `<6.1`; current TypeScript is `7.0.2`. `npm run lint` is mandated. The security-relevant rules in this spec (no `innerHTML`, no `eval`, no `SELECT *` in public paths, exact version pins, SHA-pinned actions, no tracked secrets files, no raw `console` in Workers) are project-specific, and ESLint would add a large transitive tree to an app whose brief is "no unnecessary dependencies".
- **Decision:** Use TypeScript 7.0.2 (`tsc --noEmit`, `strict`, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and implement `lint` as `scripts/lint.mjs` with unit tests for each rule. Fall back to the newest supported 6.x only if TS 7 breaks a required tool; record that in a new ADR.
- **Consequences:** No generic style linting; `.editorconfig` and review cover formatting. Rules are explicit and tested.
