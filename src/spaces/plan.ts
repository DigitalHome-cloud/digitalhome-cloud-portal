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
  const name = (types.find((t) => !/^(rdfs?|owl):/.test(t)) ?? "").replace(/^.*[:#/]/, "");
  const caps = name.match(/[A-Z]/g) ?? [];
  return (caps.length >= 2 ? caps.slice(0, 2).join("") : name.slice(0, 2)).toUpperCase() || "•";
}
