#!/usr/bin/env node
// Usage: node scripts/verify-config.mjs [--deploy <staging|production>]
// Default mode (CI) checks structure and invariants; --deploy additionally refuses placeholders.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCrossConfig, checkDeployReadiness, checkWranglerConfig, parseJsonc } from './lib/config-rules.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const issues = [];
const add = (where, message) => issues.push({ where, message });

const pub = parseJsonc(read('apps/public/wrangler.jsonc'));
const admin = parseJsonc(read('apps/admin/wrangler.jsonc'));
issues.push(...checkWranglerConfig('public', pub), ...checkWranglerConfig('admin', admin), ...checkCrossConfig(pub, admin));

// Contract copies must be byte-identical to the authoritative files.
if (read('contracts/001_initial.sql') !== read('migrations/0001_initial.sql')) add('migrations', 'migrations/0001_initial.sql differs from contracts/001_initial.sql (never edit an applied migration)');
if (read('contracts/002_venue_source.sql') !== read('migrations/0002_venue_source.sql')) add('migrations', 'migrations/0002_venue_source.sql differs from contracts/002_venue_source.sql (never edit an applied migration)');
if (read('contracts/framework.json') !== read('packages/shared/framework.json')) add('framework', 'packages/shared/framework.json differs from contracts/framework.json');

// Runtime pin must agree everywhere.
const nodeVersion = read('.node-version').trim();
const engines = JSON.parse(read('package.json')).engines?.node ?? '';
if (!/^24\.\d+\.\d+$/.test(nodeVersion)) add('.node-version', `expected an exact Node 24.x.y version, got "${nodeVersion}"`);
if (!engines.includes(nodeVersion)) add('package.json', `engines.node ("${engines}") must include .node-version (${nodeVersion})`);
if (!existsSync(resolve(root, 'package-lock.json'))) add('package-lock.json', 'lockfile is required (npm ci)');
if (!existsSync(resolve(root, '.dev.vars.example'))) add('.dev.vars.example', 'placeholder file is required');

const tracked = execFileSync('git', ['ls-files', '--cached'], { cwd: root, encoding: 'utf8' }).split('\n');
for (const f of tracked) if (/(^|\/)\.dev\.vars/.test(f) && !f.endsWith('.dev.vars.example')) add(f, 'secrets file is tracked by git');

const i = process.argv.indexOf('--deploy');
if (i !== -1) {
  const env = process.argv[i + 1];
  if (env !== 'staging' && env !== 'production') {
    console.error('usage: verify-config --deploy <staging|production>');
    process.exit(1);
  }
  const today = new Date().toISOString().slice(0, 10);
  issues.push(...checkDeployReadiness('public', pub, env, today), ...checkDeployReadiness('admin', admin, env, today));
}

if (issues.length > 0) {
  for (const x of issues) console.error(`[${x.where}] ${x.message}`);
  console.error(`\nverify-config: ${issues.length} problem(s).`);
  process.exit(1);
}
console.log(`verify-config: OK${i !== -1 ? ` (deploy-ready for ${process.argv[i + 1]})` : ' (structure; deploy placeholders not checked)'}`);
