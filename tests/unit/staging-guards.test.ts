// Staging tooling can only ever touch staging: the workflow is manual and staging-only, and no staging command has a code path
// that names production or accepts a secret from a file that could be committed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(resolve(import.meta.dirname, '../..', rel), 'utf8');

describe('the staging workflow', () => {
  const yml = read('.github/workflows/staging.yml');
  it('runs only when someone starts it, never on a push or a pull request', () => {
    expect(yml).toMatch(/^on:\n  workflow_dispatch:/m);
    expect(yml).not.toMatch(/\n\s+(push|pull_request|schedule|workflow_run|release):/);
  });
  it('uses the protected staging environment and one scoped token, and never names production', () => {
    expect(yml).toContain('environment: staging');
    expect([...yml.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1])).toEqual(['CLOUDFLARE_API_TOKEN']);
    const code = yml.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n'); // comments may say what it cannot do
    expect(code.toLowerCase().replace(/staging/g, '')).not.toContain('production');
  });
  it('deploys only if asked to, after the tests, and writes the non-secret values from a variable', () => {
    expect(yml).toMatch(/Deploy the staging public Worker\n\s+if: inputs\.action == 'deploy'/);
    expect(yml).toMatch(/Tests[^\n]*\n\s+if: inputs\.action == 'deploy'/);
    expect(yml).toContain('vars.STAGING_ENV');
  });
});

describe('the staging commands', () => {
  const sources = ['scripts/staging.ts', 'scripts/staging-turnstile.ts', 'scripts/lib/staging-cli.ts', 'scripts/lib/staging-overlay.ts'].map(read).join('\n').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n'); // code only: comments may say what it cannot do
  it('have no way to name production', () => {
    expect(sources).not.toMatch(/'--env',\s*'production'/);
    expect(sources).not.toMatch(/--env production/);
    // (the overlay READS the production block, only to prove staging and production do not share a database; nothing sends to it)
    expect(sources).not.toMatch(/deploy[^\n]*production|migrations apply[^\n]*production|d1', 'execute'[^\n]*production/);
  });
  it('keep every secret out of files, command lines and the console', () => {
    expect(sources).not.toMatch(/console\.log\([^)]*(secret|SECRET)/);
    expect(sources).not.toMatch(/writeFileSync\([^)]*secret/i);
    expect(sources).not.toMatch(/'-w',\s*[a-z]/); // the Keychain is written over standard input, never as an argument
  });
});
