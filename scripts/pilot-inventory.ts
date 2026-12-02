// Writes docs/PILOT_PLACES.md from scripts/lib/pilot-places.ts (npm run pilot:inventory). A test fails if the two drift apart.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pilotInventoryMarkdown } from './lib/pilot-places.ts';

const out = resolve(import.meta.dirname, '../docs/PILOT_PLACES.md');
writeFileSync(out, pilotInventoryMarkdown());
process.stdout.write(`Wrote ${out}\n`);
