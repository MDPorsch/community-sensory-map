// Covers spec 02/06: seed/migrate scripts "refuse remote and prod env" and CI/local tasks never need production
// credentials. These run the real script; every case must exit with status 2 BEFORE Wrangler is ever invoked.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');

function run(args: string[], env: Record<string, string> = {}) {
  const clean = { ...process.env };
  for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_KEY', 'APP_ENV']) delete clean[k];
  return spawnSync('node', ['scripts/db-local.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...clean, ...env } });
}

describe('db-local safety guards', () => {
  it.each([
    ['--remote flag', ['seed', '--remote'], {}],
    ['--env flag', ['migrate', '--env', 'production'], {}],
    ['--preview flag', ['seed', '--preview'], {}],
    ['APP_ENV=production', ['seed'], { APP_ENV: 'production' }],
    ['APP_ENV=staging', ['migrate'], { APP_ENV: 'staging' }],
    ['a Cloudflare API token in the environment', ['seed'], { CLOUDFLARE_API_TOKEN: 'not-a-real-token' }],
    ['a Cloudflare account id in the environment', ['migrate'], { CLOUDFLARE_ACCOUNT_ID: 'not-a-real-id' }],
  ])('refuses with %s', (_label, args, env) => {
    const r = run(args, env);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('Refusing to run');
    expect(r.stdout).not.toMatch(/wrangler|Executing on/i); // Wrangler was never started
  });
  it('rejects an unknown command with a usage message', () => {
    const r = run(['drop-everything']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Usage');
  });
});
