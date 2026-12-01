// Measures what the public read path costs in D1 rows and processing time at realistic synthetic volumes
// (npm run measure:d1). Local emulator only, ephemeral store, obviously synthetic data. Review finding SM-005.
// D1 billing counts rows READ (scanned), so rows_read is the number that matters for the free tier (5,000,000 per day).
import { applyMigrations, openTestDb } from '../tests/integration/harness.ts';
import { countWindow, expectedRows, listObservationPlan, measureListLegacy, measureListNow, measureProfile, seedVolume } from '../tests/integration/volume.ts';
import type { VolumeShape } from '../tests/integration/volume.ts';

const TODAY = '2026-11-30';
const FREE_ROWS_READ_PER_DAY = 5_000_000;
const SHAPES: { label: string; shape: VolumeShape }[] = [
  { label: 'Pilot start: 15 places, 2 years', shape: { locations: 15, communityPerLocation: 60, officialLocations: 15, officialPerLocation: 4, years: 2, today: TODAY } },
  { label: 'Pilot cap: 250 places, 3 years', shape: { locations: 250, communityPerLocation: 120, officialLocations: 15, officialPerLocation: 6, years: 3, today: TODAY } },
  { label: 'Stress: 250 places, 5 years', shape: { locations: 250, communityPerLocation: 400, officialLocations: 30, officialPerLocation: 10, years: 5, today: TODAY } },
];

const fmt = (n: number): string => n.toLocaleString('en-GB');
const out: string[] = [];
out.push('| Scenario | Observation rows | In the 365-day window | List read before: rows read | List read now: rows read | Reduction | Rows returned before / now | JS processing before / now (ms) | Page views per day on the free tier, before / now |');
out.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
const extra: string[] = [];

for (const { label, shape } of SHAPES) {
  const t = await openTestDb();
  try {
    await applyMigrations(t.db);
    const total = await seedVolume(t.db, shape);
    const win = await countWindow(t.db, TODAY);
    const legacy = await measureListLegacy(t.db, TODAY);
    const now = await measureListNow(t.db, TODAY);
    const profile = await measureProfile(t.db, '00000001-0000-4000-8000-000000000001', TODAY);
    const plan = await listObservationPlan(t.db, TODAY);
    out.push(
      `| ${label} | ${fmt(total)} | ${fmt(win.inWindow)} | ${fmt(legacy.rowsRead)} | ${fmt(now.rowsRead)} | ${(legacy.rowsRead / now.rowsRead).toFixed(1)}x | ${fmt(legacy.rowsReturned)} / ${fmt(now.rowsReturned)} | ${legacy.processMs} / ${now.processMs} | ${fmt(Math.floor(FREE_ROWS_READ_PER_DAY / legacy.rowsRead))} / ${fmt(Math.floor(FREE_ROWS_READ_PER_DAY / now.rowsRead))} |`,
    );
    extra.push(`- ${label} (expected ${fmt(expectedRows(shape).total)} rows): official profile read ${fmt(profile.rowsRead)} rows read, ${profile.queries} queries, ${profile.processMs} ms processing. List payload from D1: ${fmt(legacy.bytes)} B before, ${fmt(now.bytes)} B now. D1-reported time: ${legacy.dbMs} ms before, ${now.dbMs} ms now.`);
    extra.push(`  - plan: ${plan.join(' | ')}`);
  } finally {
    await t.dispose();
  }
}
process.stdout.write(`${out.join('\n')}\n\n${extra.join('\n')}\n`);
