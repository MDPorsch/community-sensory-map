// Helpers shared by the staging commands (scripts/staging.ts, scripts/staging-turnstile.ts).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './staging-overlay.ts';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const ENV_FILE = resolve(root, process.env['STAGING_ENV_FILE'] ?? 'staging.env');

export const die = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};

export const values = (): Record<string, string> => (existsSync(ENV_FILE) ? parseEnvFile(readFileSync(ENV_FILE, 'utf8')) : {});

/** Set or replace one KEY=VALUE line in staging.env, keeping everything else (comments included) as it is. */
export function setValue(key: string, value: string): void {
  const text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim().startsWith(`${key}=`));
  if (at >= 0) lines[at] = `${key}=${value}`;
  else {
    const commented = lines.findIndex((l) => l.trim().startsWith(`# ${key}=`));
    if (commented >= 0) lines.splice(commented, 0, `${key}=${value}`);
    else lines.push(`${key}=${value}`);
  }
  writeFileSync(ENV_FILE, lines.join('\n').replace(/\n*$/, '\n'));
}

export function wrangler(args: string[], v: Record<string, string>, opts: { capture?: boolean; input?: string; env?: Record<string, string> } = {}): { status: number; out: string } {
  const r = spawnSync('npx', ['wrangler', ...args], {
    cwd: root,
    encoding: 'utf8',
    ...(opts.input !== undefined ? { input: opts.input } : {}),
    stdio: opts.capture || opts.input !== undefined ? ['pipe', 'pipe', 'pipe'] : 'inherit',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', ...(v['CLOUDFLARE_ACCOUNT_ID'] ? { CLOUDFLARE_ACCOUNT_ID: v['CLOUDFLARE_ACCOUNT_ID'] } : {}), ...(opts.env ?? {}) },
  });
  return { status: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

export function refuseUnsafe(): void {
  if (process.env['APP_ENV'] === 'production') die('Refusing: APP_ENV=production is set in this shell.');
  // On a person's computer, staging uses their own Wrangler login, so no token can be used by mistake. In the manual staging workflow
  // on GitHub the scoped token of the protected `staging` environment is the only credential there is.
  if (process.env['GITHUB_ACTIONS'] === 'true') return;
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY']) if (process.env[name]) die(`Refusing: ${name} is set in this shell. Staging commands use your own Wrangler login, so no token can be used by mistake.`);
}

export function assertAccount(v: Record<string, string>): void {
  const id = v['CLOUDFLARE_ACCOUNT_ID'] ?? die('Set CLOUDFLARE_ACCOUNT_ID in staging.env.');
  const who = wrangler(['whoami'], v, { capture: true });
  if (who.status !== 0 || !who.out.includes(id)) die(`Refusing: the Wrangler login is not for account ${id}. Run \`npx wrangler login\` with the right account, then try again.`);
}
