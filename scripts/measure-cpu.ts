// Measures the Worker-side processing cost of the list read model at realistic synthetic volumes (G-26). Local only, synthetic
// data, nothing real touched. Two ways of producing the same cards: looping over every observation in the Worker (rows) or
// merging counts the database already grouped (groups). The FIRST call in a fresh process is what a cold request pays
// (code not yet optimised by the engine), so each path is timed in its own process: the first call and the median of 30 more.
// Time spent inside D1 is not Worker CPU and is not measured here; production CPU can only be read from a deployed Worker.
import { spawnSync } from 'node:child_process';
import { buildPublicCards, buildPublicCardsFromGroups } from '../packages/shared/src/aggregation.ts';
import { loadPublicGroups, loadPublicSnapshot } from '../packages/shared/src/db.ts';
import { toListCard } from '../packages/shared/src/list-model.ts';
import { applyMigrations, openTestDb } from '../tests/integration/harness.ts';
import { seedVolume } from '../tests/integration/volume.ts';
import type { VolumeShape } from '../tests/integration/volume.ts';

const TODAY = '2026-11-30';
const SHAPES: Record<string, VolumeShape> = {
  'pilot start: 15 places': { locations: 15, communityPerLocation: 60, officialLocations: 15, officialPerLocation: 4, years: 2, today: TODAY },
  'ceiling: 250 places, 3 years': { locations: 250, communityPerLocation: 120, officialLocations: 15, officialPerLocation: 6, years: 3, today: TODAY },
  'stress: 250 places, 5 years': { locations: 250, communityPerLocation: 400, officialLocations: 30, officialPerLocation: 10, years: 5, today: TODAY },
};
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

const [mode, shapeName] = process.argv.slice(2);
if (mode === 'child') {
  const shape = SHAPES[shapeName as string] as VolumeShape;
  const path = process.argv[4] as 'rows' | 'groups';
  const t = await openTestDb();
  try {
    await applyMigrations(t.db);
    await seedVolume(t.db, shape);
    const snap = path === 'rows' ? await loadPublicSnapshot(t.db, TODAY) : null;
    const grouped = path === 'groups' ? await loadPublicGroups(t.db, TODAY) : null;
    const run = (): number => {
      const t0 = performance.now();
      const cards = snap ? buildPublicCards(snap.locations, snap.facilities, snap.observations, TODAY) : buildPublicCardsFromGroups(grouped!.locations, grouped!.facilities, grouped!.groups);
      JSON.stringify({ data: { locations: cards.map(toListCard) } });
      return performance.now() - t0;
    };
    const first = run();
    const warm = median(Array.from({ length: 30 }, run));
    const rows = snap ? snap.observations.length : grouped!.groups.length;
    process.stdout.write(JSON.stringify({ first, warm, rows }));
  } finally {
    await t.dispose();
  }
  process.exit(0);
}

const lines = ['| Scenario | Path | Rows the Worker receives | First call (ms) | Later calls, median (ms) |', '|---|---|---:|---:|---:|'];
for (const name of Object.keys(SHAPES)) {
  for (const path of ['rows', 'groups'] as const) {
    const r = spawnSync('node', [new URL(import.meta.url).pathname, 'child', name, path], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${name}/${path}: ${r.stderr}`);
    const m = JSON.parse(r.stdout.trim().split('\n').pop() as string) as { first: number; warm: number; rows: number };
    lines.push(`| ${name} | ${path === 'rows' ? 'every observation (before)' : 'database-side counts (now)'} | ${m.rows.toLocaleString('en-GB')} | ${m.first.toFixed(1)} | ${m.warm.toFixed(1)} |`);
  }
}
process.stdout.write(`${lines.join('\n')}\n`);
