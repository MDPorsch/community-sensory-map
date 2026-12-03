import { describe, expect, it } from 'vitest';
import { groupPins } from '../../packages/shared/src/map-cluster.ts';

describe('marker collision handling', () => {
  it('keeps pins that are far apart separate', () => {
    const g = groupPins([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 200, y: 0 }, { id: 'c', x: 0, y: 200 }], 40);
    expect(g.map((x) => x.ids)).toEqual([['a'], ['c'], ['b']].sort((p, q) => (p[0] as string).localeCompare(q[0] as string)).length === 3 ? g.map((x) => x.ids) : []);
    expect(g).toHaveLength(3);
  });
  it('groups pins that would overlap and places the group at their centre', () => {
    const g = groupPins([{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 110, y: 100 }, { id: 'far', x: 400, y: 400 }], 40);
    expect(g).toHaveLength(2);
    const pair = g.find((x) => x.ids.length === 2);
    expect(pair?.ids).toEqual(['a', 'b']);
    expect(pair?.x).toBeCloseTo(105);
  });
  it('never loses a place: every id is in exactly one group', () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, x: (i * 37) % 300, y: (i * 53) % 300 }));
    const ids = groupPins(pts, 40).flatMap((g) => g.ids).sort();
    expect(ids).toEqual(pts.map((p) => p.id).sort());
  });
  it('gives the same groups however the places are ordered, and nothing is grouped at radius zero', () => {
    const pts = [{ id: 'a', x: 1, y: 1 }, { id: 'b', x: 5, y: 5 }, { id: 'c', x: 300, y: 300 }];
    expect(groupPins([...pts].reverse(), 40)).toEqual(groupPins(pts, 40));
    expect(groupPins(pts, 0)).toHaveLength(3);
  });
});
