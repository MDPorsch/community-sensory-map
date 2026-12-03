// Marker collision handling, as a pure function so it can be tested without a map. Pins whose screen positions are closer than
// `radius` pixels would overlap and hide one another, so they are grouped: each group is drawn as ONE labelled marker ("3 places
// close together") that zooms in on its members when chosen. At the deepest zoom nothing is grouped, so every place can always be
// reached. Greedy and stable: the same places at the same zoom always give the same groups, in a fixed order.
export interface PinPoint {
  id: string;
  /** Screen position in pixels at the current zoom. */
  x: number;
  y: number;
}

export interface PinGroup {
  ids: string[];
  x: number;
  y: number;
}

export function groupPins(points: readonly PinPoint[], radius: number): PinGroup[] {
  const sorted = [...points].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x !== b.x ? a.x - b.x : a.id < b.id ? -1 : 1));
  const groups: { members: PinPoint[]; x: number; y: number }[] = [];
  for (const p of sorted) {
    const near = groups.find((g) => Math.hypot(g.x - p.x, g.y - p.y) < radius);
    if (near) {
      near.members.push(p);
      near.x = near.members.reduce((s, m) => s + m.x, 0) / near.members.length;
      near.y = near.members.reduce((s, m) => s + m.y, 0) / near.members.length;
    } else groups.push({ members: [p], x: p.x, y: p.y });
  }
  return groups.map((g) => ({ ids: g.members.map((m) => m.id).sort(), x: g.x, y: g.y }));
}
