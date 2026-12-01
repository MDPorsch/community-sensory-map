// Route-level harness (ADR-0002): spawns the REAL `wrangler dev --local` for the public Worker on a free port with an
// isolated persist directory. Never touches a remote. Everything it creates lives in a temp directory.
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureInserts, renderSeedSql } from '../fixtures/index.ts';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIG = 'apps/public/wrangler.jsonc';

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
  const r = spawnSync('node', ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`build failed: ${r.stderr}`);
}

export async function startServer(opts: StartOptions = {}): Promise<Server> {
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
  return { base, stop: cleanup, query };
}
