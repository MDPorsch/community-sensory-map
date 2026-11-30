#!/usr/bin/env node
// Runs the project lint rules over every tracked or not-ignored file. See scripts/lib/lint-rules.ts.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText, lintTrackedFiles } from './lib/lint-rules.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => f !== 'package-lock.json');

const tracked = execFileSync('git', ['ls-files', '--cached'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);

const violations = [...lintTrackedFiles(tracked)];
for (const f of files) {
  let text;
  try {
    text = readFileSync(resolve(root, f), 'utf8');
  } catch {
    continue; // deleted in the working tree
  }
  violations.push(...lintText(f, text));
}

if (violations.length > 0) {
  for (const v of violations) console.error(`${v.file}:${v.line}  [${v.rule}]  ${v.message}`);
  console.error(`\n${violations.length} lint violation(s).`);
  process.exit(1);
}
console.log(`lint: ${files.length} files checked, 0 violations.`);
