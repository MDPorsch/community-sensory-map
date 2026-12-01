// Runs once, before the integration test files (which run in parallel): builds dist/ so no file rebuilds it underneath another.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export default function setup(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const r = spawnSync('node', ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`build failed: ${r.stderr}`);
  process.env['SM_ASSETS_BUILT'] = '1'; // inherited by the test workers started after this
}
