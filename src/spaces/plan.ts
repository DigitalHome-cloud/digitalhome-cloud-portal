/**
 * The plan of a level (darkfactory ADR 0025): each room's outline in metres,
 * on the level's own grid, y down as on paper. Pure; the prototype's
 * floor-plan geometry (core blockly/floorplan/geometry.mjs), in metres.
 */
export type Pt = [number, number];

export const GRID = 0.1;               // snap to 10 cm
const MIN = 0.5;                       // no side shorter than 50 cm
export const snap = (v: number) => Math.round(v / GRID) * GRID;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The outline's area in m², to one decimal. */
export function area(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return Math.round(Math.abs(a / 2) * 10) / 10;
}

export function bounds(p: Pt[]) {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export const rect = (x: number, y: number, w: number, h: number): Pt[] =>
  [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [r2(snap(a)), r2(snap(b))] as Pt);

export const move = (p: Pt[], dx: number, dy: number): Pt[] => p.map(([x, y]) => [r2(snap(x + dx)), r2(snap(y + dy))]);

export const moveVertex = (p: Pt[], i: number, dx: number, dy: number): Pt[] =>
  p.map((q, k) => (k === i ? [r2(snap(q[0] + dx)), r2(snap(q[1] + dy))] : q));

/** A new corner in the middle of edge i (from corner i to i + 1). */
export function splitEdge(p: Pt[], i: number): Pt[] {
  const a = p[i], b = p[(i + 1) % p.length];
  const out = p.slice();
  out.splice(i + 1, 0, [r2(snap((a[0] + b[0]) / 2)), r2(snap((a[1] + b[1]) / 2))]);
  return out;
}

/** Drop corner i, keeping at least a triangle. */
export const dropVertex = (p: Pt[], i: number): Pt[] => (p.length > 3 ? p.filter((_, k) => k !== i) : p);

/** Stretch a rectangle-ish outline by its bounding box: scale every corner. */
export function resize(p: Pt[], w: number, h: number): Pt[] {
  const b = bounds(p);
  const sx = Math.max(MIN, w) / (b.w || 1), sy = Math.max(MIN, h) / (b.h || 1);
  return p.map(([x, y]) => [r2(snap(b.x + (x - b.x) * sx)), r2(snap(b.y + (y - b.y) * sy))]);
}

/** Where a new room goes: a square of its area (or 3 × 3 m) right of what is drawn. */
export function place(drawn: Pt[][], m2?: number): Pt[] {
  const side = Math.max(2, Math.sqrt(m2 && m2 > 0 ? m2 : 9));
  const right = drawn.length ? Math.max(...drawn.map((p) => bounds(p).x + bounds(p).w)) : 0;
  return rect(drawn.length ? right + 0.5 : 0, 0, side, (m2 && m2 > 0 ? m2 : 9) / side);
}

/** The view box around every outline, with a margin. */
export function view(all: Pt[][]): { x: number; y: number; w: number; h: number } {
  if (!all.length) return { x: -1, y: -1, w: 12, h: 8 };
  const b = bounds(all.flat());
  return { x: b.x - 1, y: b.y - 1, w: Math.max(8, b.w + 2), h: Math.max(6, b.h + 2) };
}

/** Is p inside the outline (even-odd)? */
export function inside(p: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The rectangle between two corners dragged in any direction, on the grid. */
export const span = (a: Pt, b: Pt): Pt[] => rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

/**
 * Which outlines a drawn rectangle lies over, by index: those holding at
 * least a tenth of it, or that it covers by more than half. Brushing a
 * neighbour's wall does not count.
 */
export function under(box: Pt[], polys: Pt[][]): number[] {
  const N = 20;
  const share = (of: Pt[], other: Pt[]) => {
    const b = bounds(of);
    let all = 0, hit = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p: Pt = [b.x + ((i + 0.5) * b.w) / N, b.y + ((j + 0.5) * b.h) / N];
      if (!inside(p, of)) continue;
      all++;
      if (inside(p, other)) hit++;
    }
    return all ? hit / all : 0;
  };
  return polys.map((_, k) => k).filter((k) => share(box, polys[k]) >= 0.1 || share(polys[k], box) > 0.5);
}

/** Where a room's name goes: its middle, or, with zones over it, the point in it farthest from them and from its walls. */
export function nameSpot(poly: Pt[], zones: Pt[][]): Pt {
  const b = bounds(poly);
  const mid: Pt = [poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length];
  if (!zones.length) return mid;
  let best = mid, far = 0;
  const N = 16;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const p: Pt = [b.x + ((i + 0.5) * b.w) / N, b.y + ((j + 0.5) * b.h) / N];
    if (!inside(p, poly) || zones.some((z) => inside(p, z))) continue;
    const d = Math.min(...[poly, ...zones].map((o) => nearestEdge(p, o).dist));
    if (d > far) { far = d; best = p; }
  }
  return best;
}

/** Where an item not yet placed is drawn: a grid inside the room, 0.6 m apart, else the middle. */
export function spotFor(poly: Pt[], idx: number): Pt {
  const b = bounds(poly);
  const cells: Pt[] = [];
  for (let y = b.y + 0.4; y < b.y + b.h - 0.2; y += 0.6) for (let x = b.x + 0.4; x < b.x + b.w - 0.2; x += 0.6) if (inside([x, y], poly)) cells.push([r2(x), r2(y)]);
  if (cells.length) return cells[idx % cells.length];
  return [r2(poly.reduce((s, q) => s + q[0], 0) / poly.length), r2(poly.reduce((s, q) => s + q[1], 0) / poly.length)];
}

/** A short mark for an item from its type: SocketOutlet → SO, Light → L. */
export function mark(types: string[]): string {
  if (types.includes("brick:ICT_Rack")) return "▤";
  const name = (types.find((t) => !/^(rdfs?|owl):/.test(t)) ?? "").replace(/^.*[:#/]/, "");
  const caps = name.match(/[A-Z]/g) ?? [];
  return (caps.length >= 2 ? caps.slice(0, 2).join("") : name.slice(0, 2)).toUpperCase() || "•";
}

/* -- walls, doors and windows -------------------------------------------- */

export const WALL = { outer: 0.25, inner: 0.12 };

/** The point on edge i of the outline nearest to p, with how far along it is (0..1) and how far away. */
export function nearestEdge(p: Pt, poly: Pt[]): { i: number; a: Pt; b: Pt; t: number; foot: Pt; dist: number } {
  let best = { i: 0, a: poly[0], b: poly[1 % poly.length], t: 0, foot: poly[0], dist: Infinity };
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    const foot: Pt = [a[0] + dx * t, a[1] + dy * t];
    const dist = Math.hypot(p[0] - foot[0], p[1] - foot[1]);
    if (dist < best.dist) best = { i, a, b, t, foot, dist };
  });
  return best;
}

/** Which edges of each outline another room shares (an inner wall), on the same level. */
export function sharedEdges(polys: Pt[][], tol = 0.06): boolean[][] {
  const near = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy || 1;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
    const f: Pt = [a[0] + dx * t, a[1] + dy * t];
    return { t, d: Math.hypot(p[0] - f[0], p[1] - f[1]) };
  };
  return polys.map((poly, k) => poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return polys.some((other, m) => m !== k && other.some((c, j) => {
      const d = other[(j + 1) % other.length];
      const pc = near(c, a, b), pd = near(d, a, b);
      if (pc.d > tol || pd.d > tol) return false;                       // not on the same line
      const lo = Math.max(0, Math.min(pc.t, pd.t)), hi = Math.min(1, Math.max(pc.t, pd.t));
      return (hi - lo) * len > 0.2;                                     // overlapping by more than 20 cm
    }));
  }));
}

/**
 * A door or window on its room's nearest wall: the gap's ends, the wall's
 * direction, and the normal into the room (for a door's swing).
 */
export function openingOn(poly: Pt[], at: Pt, width: number) {
  const e = nearestEdge(at, poly);
  const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], len = Math.hypot(dx, dy) || 1;
  const u: Pt = [dx / len, dy / len];
  const w = Math.min(width, len);
  const c = Math.max(w / 2, Math.min(len - w / 2, e.t * len));          // the whole gap stays on the wall
  const a: Pt = [e.a[0] + u[0] * (c - w / 2), e.a[1] + u[1] * (c - w / 2)];
  const b: Pt = [e.a[0] + u[0] * (c + w / 2), e.a[1] + u[1] * (c + w / 2)];
  let n: Pt = [-u[1], u[0]];
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (!inside([mid[0] + n[0] * 0.05, mid[1] + n[1] * 0.05], poly)) n = [-n[0], -n[1]];
  return { edge: e.i, a, b, u, n, centre: mid, width: w };
}

/** A door's swing: the leaf from the hinge (a) into the room, and the arc to the other jamb, as points. */
export function swing(a: Pt, b: Pt, n: Pt): { leaf: Pt; arc: Pt[] } {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const leaf: Pt = [a[0] + n[0] * w, a[1] + n[1] * w];
  const start = Math.atan2(b[1] - a[1], b[0] - a[0]), end = Math.atan2(n[1], n[0]);
  let d = end - start;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const arc: Pt[] = [];
  for (let k = 0; k <= 12; k++) { const g = start + (d * k) / 12; arc.push([a[0] + Math.cos(g) * w, a[1] + Math.sin(g) * w]); }
  return { leaf, arc };
}
