// Integration harness (ADR-0002): real D1 emulation (workerd) through Wrangler's documented
// getPlatformProxy, with an EPHEMERAL in-memory store. Never touches a remote or a persisted DB.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export interface TestDb {
  db: D1Database;
  dispose: () => Promise<void>;
}

export async function openTestDb(): Promise<TestDb> {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: resolve(root, 'apps/public/wrangler.jsonc'),
    persist: false,
  });
  return { db: proxy.env.DB, dispose: () => proxy.dispose() };
}

/** Splits a migration into statements: drops `--` comment lines, splits on `;` at line ends. */
export function splitStatements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Applies every migrations/*.sql file in name order, exactly as written. */
export async function applyMigrations(db: D1Database): Promise<number> {
  const dir = resolve(root, 'migrations');
  let n = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of splitStatements(readFileSync(resolve(dir, file), 'utf8'))) {
      await db.prepare(stmt).run();
      n++;
    }
  }
  return n;
}

export type Param = string | number | null;

export async function insertRow(db: D1Database, table: string, row: Record<string, Param>, literals: Record<string, string> = {}): Promise<void> {
  const cols = Object.keys(row);
  const placeholders = cols.map((c) => (c in literals ? (literals[c] as string) : '?'));
  const params = cols.filter((c) => !(c in literals)).map((c) => row[c] as Param);
  await db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`).bind(...params).run();
}

/** Runs a promise that must fail with a database error and returns the message for inspection. */
export async function failure(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? '')}` : String(e);
  }
  throw new Error('expected the database to reject this statement, but it succeeded');
}
