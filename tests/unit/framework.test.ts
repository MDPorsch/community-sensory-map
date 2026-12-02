// Covers: framework v1.0 definition integrity (spec 01 "Framework"), D02 key sets, and that the shared copy
// of the framework equals the authoritative contract file.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CATEGORIES, CATEGORY_IDS, FACILITY_IDS, FRAMEWORK_VERSION, QUICK_CATEGORY_IDS, TIME_BANDS,
  categoryLabel, isCategoryId, isFacilityId, isTimeBand, publicFramework,
} from '../../packages/shared/src/framework.ts';

const read = (p: string) => readFileSync(resolve(import.meta.dirname, '../..', p), 'utf8');

describe('framework v1.0', () => {
  it('is version 1.0 with eight categories in the specified order', () => {
    expect(FRAMEWORK_VERSION).toBe('1.0');
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      'sound_level', 'sound_predictability', 'lighting_level', 'lighting_quality', 'crowd_level', 'smell', 'visual_stimulation', 'exit_refuge',
    ]);
    expect([...CATEGORY_IDS]).toEqual(CATEGORIES.map((c) => c.id));
  });
  it('gives every category a label, an icon and five non-empty anchors', () => {
    for (const c of CATEGORIES) {
      expect(c.label.length).toBeGreaterThan(0);
      expect(c.icon.length).toBeGreaterThan(0);
      expect(Object.keys(c.anchors)).toEqual(['1', '2', '3', '4', '5']);
      for (const text of Object.values(c.anchors)) expect(text.length).toBeGreaterThan(3);
    }
    expect(categoryLabel('exit_refuge')).toBe('Exit and refuge');
  });
  it('the quick form is exactly four of the eight categories', () => {
    expect([...QUICK_CATEGORY_IDS]).toEqual(['sound_level', 'lighting_level', 'crowd_level', 'exit_refuge']);
    for (const id of QUICK_CATEGORY_IDS) expect(CATEGORY_IDS).toContain(id);
  });
  it('has nine facilities and six time bands', () => {
    expect(FACILITY_IDS).toHaveLength(9);
    expect(TIME_BANDS).toEqual(['morning', 'midday', 'afternoon', 'evening', 'late', 'unknown']);
  });
  it('exposes a public document with labels for every facility and band', () => {
    const doc = publicFramework();
    expect(doc.version).toBe('1.0');
    expect(doc.categories).toHaveLength(8);
    expect(doc.facilities).toHaveLength(9);
    expect(doc.facilities.every((f) => f.label.length > 0)).toBe(true);
    expect(doc.time_bands.map((b) => b.id)).toEqual([...TIME_BANDS]);
    expect(doc.scale).toEqual([1, 2, 3, 4, 5]);
  });
  it('type guards accept members and reject everything else', () => {
    expect(isCategoryId('smell')).toBe(true);
    expect(isCategoryId('Smell')).toBe(false);
    expect(isCategoryId(3)).toBe(false);
    expect(isTimeBand('late')).toBe(true);
    expect(isTimeBand('night')).toBe(false);
    expect(isFacilityId('seating')).toBe(true);
    expect(isFacilityId('pool')).toBe(false);
  });
  it('the shared copy of framework.json is byte-identical to the contract', () => {
    expect(read('packages/shared/framework.json')).toBe(read('contracts/framework.json'));
  });
  it('every migration is byte-identical to its contract SQL', () => {
    expect(read('migrations/0001_initial.sql')).toBe(read('contracts/001_initial.sql'));
    expect(read('migrations/0002_venue_source.sql')).toBe(read('contracts/002_venue_source.sql'));
  });
  it('anchors never frame a high number as "bad" or a low number as "good" in their labels', () => {
    for (const c of CATEGORIES) expect(`${c.label}`.toLowerCase()).not.toMatch(/\b(good|bad|safe|unsafe|friendly)\b/);
  });
});
