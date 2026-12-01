// Owner-run check of the real MapTiler key (npm run check:maptiler -- --yes). It contacts MapTiler with TWO tile requests from
// your own account, so it asks for --yes, refuses to run in CI, and reads the key from the environment (never from the
// command line, so it never lands in your shell history). The key is never printed or written anywhere.
import { readFileSync } from 'node:fs';
import { probeMaptiler } from './lib/maptiler-check.ts';
import { parseJsonc } from './lib/config-rules.ts';

const fail = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};
if (process.env['CI']) fail('Refusing to run in CI: this uses a real key.');
if (!process.argv.includes('--yes')) fail('This makes two tile requests with your own MapTiler key (they count towards your quota).\nRun it again with: npm run check:maptiler -- --yes');
const key = process.env['MAPTILER_KEY'] ?? '';
if (key === '' || key === 'OWNER_SUPPLIED') fail('Set MAPTILER_KEY in this shell first, for example:\n  read -s MAPTILER_KEY && export MAPTILER_KEY\n  PUBLIC_ORIGIN=https://your-public-address npm run check:maptiler -- --yes');
const origin = process.env['PUBLIC_ORIGIN'] ?? '';
if (!/^https:\/\/[a-z0-9.-]+$/.test(origin)) fail('Set PUBLIC_ORIGIN to your public site address exactly as visitors see it, for example https://map.example.org (no path, no trailing slash).');
const style = process.env['MAP_STYLE_ID'] ?? 'streets-v4';

const local = (parseJsonc(readFileSync(new URL('../apps/public/wrangler.jsonc', import.meta.url), 'utf8')) as { vars: Record<string, string> }).vars;
let bounds: [number, number, number, number];
try {
  bounds = JSON.parse(process.env['CITY_BOUNDS_JSON'] ?? local['CITY_BOUNDS_JSON'] ?? '') as [number, number, number, number];
} catch {
  bounds = fail('CITY_BOUNDS_JSON is not valid.');
}

const probes = await probeMaptiler({ key, style, origin, bounds, fetchImpl: (url, init) => fetch(url, init) });
for (const p of probes) process.stdout.write(`${p.ok ? 'PASS' : 'FAIL'}  ${p.name}: ${p.detail}\n`);
process.exit(probes.every((p) => p.ok) ? 0 : 1);
