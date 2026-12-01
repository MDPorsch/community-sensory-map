#!/usr/bin/env node
// Usage: node scripts/traceability.mjs [--write]
// Default: validates REQUIREMENTS_TRACEABILITY.md and fails if the summary block is stale. --write refreshes the block.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMatrix, validateRows, withSummary } from './lib/traceability.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = resolve(root, 'REQUIREMENTS_TRACEABILITY.md');
const md = readFileSync(file, 'utf8');
const rows = parseMatrix(md);
const problems = validateRows(rows, (p) => existsSync(resolve(root, p)));
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  console.error(`\n${problems.length} traceability problem(s).`);
  process.exit(1);
}
const updated = withSummary(md, rows);
if (process.argv.includes('--write')) {
  if (updated !== md) writeFileSync(file, updated);
  console.log(`traceability: ${rows.length} requirements; summary ${updated !== md ? 'updated' : 'already current'}.`);
} else if (updated !== md) {
  console.error('traceability: summary block is stale. Run: npm run docs:traceability');
  process.exit(1);
} else {
  console.log(`traceability: ${rows.length} requirements, all rules satisfied, summary current.`);
}
