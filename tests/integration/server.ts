// Route-level harness (ADR-0002): spawns the REAL `wrangler dev --local` for the public Worker on a free port with an
// isolated persist directory. Never touches a remote. Everything it creates lives in a temp directory.
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { JWK } from 'jose';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureInserts, renderSeedSql } from '../fixtures/index.ts';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIG = 'apps/public/wrangler.jsonc';
const PUBLIC_CONFIG = CONFIG;

/** Process groups of every server this module started, so nothing can outlive the test process. */
const running = new Set<number>();
function killGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    /* already gone */
  }
}
process.on('exit', () => {
  for (const pid of running) killGroup(pid, 'SIGKILL');
});

export interface Server {
  base: string;
  stop: () => Promise<void>;
  /** Run one SQL statement against THIS server's throw-away local database and return its rows (tests only). */
  query: (sql: string) => Record<string, unknown>[];
  /** Where this server keeps its throw-away database (for export/restore rehearsals). */
  persist: string;
}

export interface StartOptions {
  /** Extra `--var KEY:VALUE` overrides (e.g. to simulate bad configuration). */
  vars?: Record<string, string>;
  /** Run migrations (default true). Set false to simulate an unavailable/empty database. */
  migrate?: boolean;
  /** Fixture seed (default true). */
  seed?: boolean;
  /** Extra SQL run after seeding (e.g. hostile-looking data for escaping tests). */
  extraSql?: string;
  /**
   * Switch public sharing ON for this throw-away server only: ENABLE_CONTRIBUTIONS=true, PUBLIC_ORIGIN set to the
   * server's own address, and intake un-paused. The committed configuration keeps every flag "false".
   */
  sharing?: boolean;
  /** Which Worker to run (default: the public one), for example 'apps/admin/wrangler.jsonc'. */
  config?: string;
  /** A fixed port (the preview); tests use a free one. */
  port?: number;
  /** Move every fixture visit date forward by this many days (the preview wants "recent" data on any day). */
  shiftDays?: number;
}

function wrangler(args: string[], cwd = root): void {
  const r = spawnSync('npx', ['wrangler', ...args], { cwd, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
}

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => res(port));
    });
  });
}

export function buildAssets(): void {
  if (process.env['SM_ASSETS_BUILT'] === '1') return; // already built once by the integration global setup
  const r = spawnSync('node', ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`build failed: ${r.stderr}`);
}

export async function startServer(opts: StartOptions = {}): Promise<Server> {
  const CONFIG = opts.config ?? PUBLIC_CONFIG;
  const dir = mkdtempSync(join(tmpdir(), 'sensory-map-test-'));
  const persist = join(dir, 'state');
  const port = opts.port ?? (await freePort());
  if (opts.migrate !== false) {
    wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--config', CONFIG, '--persist-to', persist]);
    if (opts.seed !== false) {
      const shift = opts.shiftDays ? `UPDATE observations SET visit_date = date(visit_date, '+${Math.trunc(opts.shiftDays)} days');\n` : '';
      const open = opts.sharing ? "UPDATE intake_settings SET paused = 0, updated_at = '2026-12-01T00:00:00Z', updated_by = 'local-preview' WHERE id = 1;\n" : '';
      const sql = `${renderSeedSql(fixtureInserts())}\n${opts.extraSql ?? ''}\n${shift}${open}`;
      const file = join(dir, 'seed.sql');
      writeFileSync(file, sql);
      wrangler(['d1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', persist, '--file', file]);
    }
  }
  const inspectorPort = await freePort(); // each instance needs its own (the default is shared)
  const args = ['wrangler', 'dev', '--config', CONFIG, '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspectorPort), '--persist-to', persist];
  const vars = { ...(opts.sharing ? { ENABLE_CONTRIBUTIONS: 'true', PUBLIC_ORIGIN: `http://127.0.0.1:${port}` } : {}), ...(opts.vars ?? {}) };
  for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`);
  const child: ChildProcess = spawn('npx', args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
  });
  if (child.pid) running.add(child.pid);
  const cleanup = async (): Promise<void> => {
    if (child.pid) {
      killGroup(child.pid, 'SIGTERM');
      await new Promise((r) => setTimeout(r, 300));
      killGroup(child.pid, 'SIGKILL');
      running.delete(child.pid);
    }
    rmSync(dir, { recursive: true, force: true });
  };
  let log = '';
  child.stdout?.on('data', (b: Buffer) => (log += b.toString()));
  child.stderr?.on('data', (b: Buffer) => (log += b.toString()));

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (child.exitCode !== null) {
      await cleanup();
      throw new Error(`wrangler dev exited early (${child.exitCode}):\n${log}`);
    }
    try {
      const r = await fetch(`${base}/api/v1/config`, { signal: AbortSignal.timeout(2_000) });
      await r.arrayBuffer();
      break;
    } catch {
      if (Date.now() > deadline) {
        await cleanup();
        throw new Error(`wrangler dev did not become ready:\n${log}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  const query = (sql: string): Record<string, unknown>[] => {
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', persist, '--json', '--command', sql], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
    if (r.status !== 0) throw new Error(`query failed:\n${r.stdout}\n${r.stderr}`);
    const out = JSON.parse(r.stdout) as { results?: Record<string, unknown>[] }[];
    return out[0]?.results ?? [];
  };
  return { base, stop: cleanup, query, persist };
}


// ---------------------------------------------------------------------------------------------------------------
// The whole stack: the public Worker AND the admin Worker over ONE throw-away database (as in production: two Workers,
// one D1). Staff sign in with a locally generated key through the TEST-ONLY sign-in; nothing here touches a real account.
// ---------------------------------------------------------------------------------------------------------------

export const STAFF = {
  moderator: 'maya@example.test',
  moderator2: 'riley@example.test',
  assessor: 'alex@example.test',
  both: 'sam@example.test',
  nobody: 'stranger@example.test',
} as const;

export const ALLOWLIST = JSON.stringify({
  [STAFF.moderator]: ['moderator'],
  [STAFF.moderator2]: ['moderator'],
  [STAFF.assessor]: ['assessor'],
  [STAFF.both]: ['moderator', 'assessor'],
});

export const ACCESS_ISSUER = 'https://test-access.example.test';
export const ACCESS_AUD = 'test-audience-tag';

export interface Signer {
  jwks: string;
  privateJwk: string;
  /** A signed Access-style token for this email. Claims can be overridden to forge bad ones. */
  token: (email: string, over?: { sub?: string; aud?: string; iss?: string; exp?: string | number; omitEmail?: boolean; key?: CryptoKey | Uint8Array; alg?: string }) => Promise<string>;
  /** A key that is NOT in the server's JWKS (for forged tokens). */
  rogue: CryptoKey | Uint8Array;
}

export async function makeSigner(): Promise<Signer> {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const pub: JWK = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const priv: JWK = { ...(await exportJWK(privateKey)), kid: 'test', alg: 'RS256' };
  const { privateKey: rogue } = await generateKeyPair('RS256');
  return {
    jwks: JSON.stringify({ keys: [pub] }),
    privateJwk: JSON.stringify(priv),
    rogue,
    token: async (email, over = {}) => {
      const jwt = new SignJWT(over.omitEmail ? {} : { email }).setProtectedHeader({ alg: (over.alg ?? 'RS256') as 'RS256', kid: 'test' }).setIssuer(over.iss ?? ACCESS_ISSUER).setAudience(over.aud ?? ACCESS_AUD).setSubject(over.sub ?? `sub-${email.split('@')[0]}`).setIssuedAt().setExpirationTime(over.exp ?? '1h');
      return jwt.sign(over.key ?? privateKey);
    },
  };
}

export interface Stack {
  pub: Server;
  /** A second public Worker process over the same database (separate memory), when asked for. */
  pub2?: Server;
  admin: Server;
  signer: Signer;
  query: (sql: string) => Record<string, unknown>[];
  stop: () => Promise<void>;
  /** The one database both Workers share. */
  persist: string;
}

export interface StackOptions {
  /** Public flags on for this throw-away stack (the committed configuration keeps every flag false). */
  flags?: { contributions?: boolean; suggestions?: boolean; corrections?: boolean; communityLocations?: boolean };
  /** Let people sign in from the admin sign-in page (the preview). Tests sign tokens themselves. */
  signInPage?: boolean;
  ports?: { pub: number; admin: number };
  /** Also start a second public Worker process on the same database, to prove changes show in every process. */
  secondPublic?: boolean;
  shiftDays?: number;
  extraSql?: string;
  /** Replace the fixture places with this SQL (the demonstration): it brings its own data, and nothing is shifted or opened after it. */
  seedSql?: string;
  /** Extra variables for either Worker. */
  pubVars?: Record<string, string>;
  adminVars?: Record<string, string>;
}

export async function startStack(opts: StackOptions = {}): Promise<Stack> {
  const signer = await makeSigner();
  const f = opts.flags ?? {};
  const flagVars = { ENABLE_CONTRIBUTIONS: String(f.contributions ?? true), ENABLE_SUGGESTIONS: String(f.suggestions ?? true), ENABLE_CORRECTIONS: String(f.corrections ?? true), ENABLE_COMMUNITY_LOCATIONS: String(f.communityLocations ?? true) };
  const pubPort = opts.ports?.pub ?? (await freePort());
  const adminPort = opts.ports?.admin ?? (await freePort());
  const pubBase = `http://127.0.0.1:${pubPort}`;
  const adminBase = `http://127.0.0.1:${adminPort}`;

  // One database, one directory: both Workers persist into it.
  const dir = mkdtempSync(join(tmpdir(), 'sensory-map-test-'));
  const persist = join(dir, 'state');
  wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--config', CONFIG, '--persist-to', persist]);
  const shift = opts.seedSql === undefined && opts.shiftDays ? `UPDATE observations SET visit_date = date(visit_date, '+${Math.trunc(opts.shiftDays)} days');\n` : '';
  const open = opts.seedSql === undefined ? "UPDATE intake_settings SET paused = 0, updated_at = '2026-12-01T00:00:00Z', updated_by = 'local-preview' WHERE id = 1;\n" : '';
  const file = join(dir, 'seed.sql');
  writeFileSync(file, `${opts.seedSql ?? renderSeedSql(fixtureInserts())}\n${opts.extraSql ?? ''}\n${shift}${open}`);
  wrangler(['d1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', persist, '--file', file]);

  const launch = async (config: string, port: number, vars: Record<string, string>, ready: string): Promise<{ stop: () => void }> => {
    const inspector = await freePort();
    const args = ['wrangler', 'dev', '--config', config, '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', persist];
    for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`);
    const child: ChildProcess = spawn('npx', args, { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
    if (child.pid) running.add(child.pid);
    let log = '';
    child.stdout?.on('data', (b: Buffer) => (log += b.toString()));
    child.stderr?.on('data', (b: Buffer) => (log += b.toString()));
    const stop = (): void => {
      if (child.pid) {
        killGroup(child.pid, 'SIGTERM');
        setTimeout(() => child.pid && killGroup(child.pid, 'SIGKILL'), 300);
        running.delete(child.pid);
      }
    };
    const deadline = Date.now() + 90_000;
    for (;;) {
      if (child.exitCode !== null) {
        stop();
        throw new Error(`wrangler dev exited early (${child.exitCode}):\n${log}`);
      }
      try {
        const r = await fetch(ready, { signal: AbortSignal.timeout(2_000) });
        await r.arrayBuffer();
        return { stop };
      } catch {
        if (Date.now() > deadline) {
          stop();
          throw new Error(`wrangler dev did not become ready:\n${log}`);
        }
        await new Promise((res) => setTimeout(res, 250));
      }
    }
  };

  const cities = { CITY_BOUNDS_JSON: '[-30.0,10.0,-29.0,11.0]' };
  const pubLaunch = await launch('apps/public/wrangler.jsonc', pubPort, { PUBLIC_ORIGIN: pubBase, ADMIN_ORIGIN: adminBase, ...flagVars, ...cities, ...(opts.pubVars ?? {}) }, `${pubBase}/api/v1/config`);
  const pub2Port = opts.secondPublic ? await freePort() : 0;
  const pub2Base = `http://127.0.0.1:${pub2Port}`;
  const pub2Launch = opts.secondPublic ? await launch('apps/public/wrangler.jsonc', pub2Port, { PUBLIC_ORIGIN: pub2Base, ADMIN_ORIGIN: adminBase, ...flagVars, ...cities, ...(opts.pubVars ?? {}) }, `${pub2Base}/api/v1/config`) : null;
  let adminLaunch: { stop: () => void };
  try {
    adminLaunch = await launch(
      'apps/admin/wrangler.jsonc',
      adminPort,
      { ADMIN_ORIGIN: adminBase, PUBLIC_ORIGIN: pubBase, ACCESS_ISSUER, ACCESS_AUD, ACCESS_TEST_JWKS: signer.jwks, ...(opts.signInPage ? { ACCESS_TEST_PRIVATE_JWK: signer.privateJwk } : {}), STAFF_ALLOWLIST_JSON: ALLOWLIST, ...flagVars, ...cities, ...(opts.adminVars ?? {}) },
      `${adminBase}/api/v1/me`,
    );
  } catch (e) {
    pubLaunch.stop();
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }

  const query = (sql: string): Record<string, unknown>[] => {
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', persist, '--json', '--command', sql], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
    if (r.status !== 0) throw new Error(`query failed:\n${r.stdout}\n${r.stderr}`);
    return ((JSON.parse(r.stdout) as { results?: Record<string, unknown>[] }[])[0]?.results ?? []);
  };
  const stop = async (): Promise<void> => {
    adminLaunch.stop();
    pubLaunch.stop();
    pub2Launch?.stop();
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  };
  const nothing = async (): Promise<void> => undefined;
  return { pub: { base: pubBase, stop: nothing, query, persist }, ...(opts.secondPublic ? { pub2: { base: pub2Base, stop: nothing, query, persist } } : {}), admin: { base: adminBase, stop: nothing, query, persist }, signer, query, stop, persist };
}
