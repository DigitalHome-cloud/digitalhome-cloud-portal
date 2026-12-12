/**
 * A home's boards as the configurations function reads them (core:
 * amplify/functions/board-shared/board.ts), and what the page works out from
 * them: the rail grid, the RCD groups, the board tree. Pure, tested in
 * tests/boards.
 */
export interface Article { seller: string; reference: string }
export interface Item {
  iri: string; id: string; kind: string; label: string; modules: number; poles?: number;
  row?: number; slot?: number; rating?: number; sensitivity?: number; rcdType?: string;
  circuit?: string; article?: Article; toVerify?: boolean;
}
export interface Circuit {
  iri: string; id: string; label: string; type?: string; rating?: number; section?: number; phase: number;
  dedicated: boolean; points?: number; appliance?: string; rcd?: string; board?: string; breaker?: string; feeds?: string; toVerify?: boolean;
}
export interface Board {
  iri: string; id: string; kind: "board" | "cabinet"; label: string; rows: number; modulesPerRow: number;
  capacity: number; used: number; room?: { iri: string; label: string };
  fedBy?: { circuit: string; from?: string }; article?: Article;
  fields: Array<{ iri: string; id: string; kind: string; label: string; rows?: number }>;
  items: Item[];
}
export interface Rcd extends Item { circuits: string[] }
export interface Finding { severity: "error" | "warning" | "info"; rule: string; item: string; label: string; message: string; practice?: string }
export interface Template {
  id: string; label: string; dwelling: string | null; equipmentLevel: string | null; electricHeating: boolean; verified: boolean;
  rows: number; modulesPerRow: number; rcds: number; circuits: number; subBoards: number; meterCabinet: boolean;
  pack?: { reference: string; label: string; preferredSeller: string | null; practiceVersion: string | null }; locked?: boolean;
}
export interface Types {
  circuitTypes: string[]; devices: Array<{ kind: string; modules: number }>; rcdTypes: string[]; sensitivities: number[];
  meterCabinetFields: string[]; catalogueClasses: string[]; edition: string | null; templates: Template[];
}
export interface Loaded {
  id: string; kind: string; version: string; country?: string; edition?: string | null;
  boards: Board[]; circuits: Circuit[]; rcds: Rcd[]; findings: Finding[]; types?: Types;
}
export interface Line {
  board: string; item: string; label: string; need: { cls: string } | null;
  article?: { seller: string; reference: string; label: string; unverified?: boolean }; problem?: string; alternatives?: number; equivalentOf?: string; preferred?: boolean;
}
export type Op = { op: string; [k: string]: unknown };

/** The boards as a tree: the meter cabinet, then each board followed by the sub-boards it feeds, with their depth. */
export function boardTree(boards: Board[]): Array<{ b: Board; depth: number }> {
  const out: Array<{ b: Board; depth: number }> = [];
  const seen = new Set<string>();
  const walk = (b: Board, depth: number) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    out.push({ b, depth });
    for (const s of boards.filter((x) => x.fedBy?.from === b.id)) walk(s, depth + 1);
  };
  for (const b of boards.filter((x) => x.kind === "cabinet")) walk(b, 0);
  for (const b of boards.filter((x) => x.kind === "board" && !x.fedBy?.from)) walk(b, 0);
  for (const b of boards) walk(b, 0);          // anything left (a sub-board whose feed is on no board)
  return out;
}

/** Each RCD's group number, and the group of each item: an RCD and the breakers of its circuits share one. */
export function groups(rcds: Rcd[], circuits: Circuit[]): Map<string, number> {
  const g = new Map<string, number>();
  rcds.forEach((r, i) => {
    g.set(r.id, i);
    for (const c of r.circuits) {
      g.set(c, i);
      const brk = circuits.find((x) => x.id === c)?.breaker;
      if (brk) g.set(brk, i);
    }
  });
  return g;
}

/** Which item covers each slot of each row (null: free). */
export function grid(b: Board): Array<Array<string | null>> {
  const rows: Array<Array<string | null>> = Array.from({ length: b.rows }, () => Array(b.modulesPerRow).fill(null));
  for (const it of b.items) {
    if (!it.row || !it.slot) continue;
    for (let k = 0; k < Math.max(1, it.modules); k++) {
      const r = rows[it.row - 1];
      if (r && it.slot - 1 + k < r.length) r[it.slot - 1 + k] = it.id;
    }
  }
  return rows;
}

/** Can `it` start at (row, slot) — inside the row, over nothing but itself? */
export function fits(b: Board, it: Item, row: number, slot: number): boolean {
  const w = Math.max(1, it.modules);
  if (row < 1 || row > b.rows || slot < 1 || slot + w - 1 > b.modulesPerRow) return false;
  const g = grid(b)[row - 1];
  for (let k = 0; k < w; k++) { const at = g[slot - 1 + k]; if (at && at !== it.id) return false; }
  return true;
}

/** The item an id names: an item on a board, or a circuit's own breaker. */
export function itemOf(boards: Board[], circuits: Circuit[], id: string): { board: Board; item: Item } | null {
  const c = circuits.find((x) => x.id === id);
  const key = c?.breaker ?? id;
  for (const b of boards) { const item = b.items.find((i) => i.id === key); if (item) return { board: b, item }; }
  return null;
}

/** Findings by what they are about, worst first. */
export function findingsFor(all: Finding[], ids: string[]): Finding[] {
  const order = { error: 0, warning: 1, info: 2 };
  return all.filter((f) => ids.includes(f.item)).sort((a, b) => order[a.severity] - order[b.severity]);
}

/** A short text of an item's values: 40 A · 30 mA · A, 16 A, … */
export function facts(it: Item): string {
  const out: string[] = [];
  if (it.rating !== undefined) out.push(`${it.rating} A`);
  if (it.sensitivity !== undefined) out.push(`${it.sensitivity} mA`);
  if (it.rcdType) out.push(it.rcdType);
  return out.join(" · ");
}
