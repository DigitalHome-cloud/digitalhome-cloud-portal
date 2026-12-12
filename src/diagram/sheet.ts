/**
 * The single-line diagram (schéma unifilaire, Übersichtsschaltplan) of a
 * home's boards, one sheet per board (darkfactory ADR 0030): the supply (the
 * main breaker, or the feed from the board above), the bus, each RCD with its
 * circuits, each circuit's breaker (rating, curve), cable section, name and
 * the end points hanging on it with their symbol, name and room. A circuit
 * feeding a sub-board points to that board's sheet.
 *
 * Pure: mm, y downwards, primitives only. svg.tsx and dxf.ts draw them; the
 * symbols are the Portal's own (src/labels/symbols), the same as on labels.
 */
import type { Board, Rcd } from "../boards/model";
import type { Circuit, Endpoint } from "../circuits/model";
import { symbolOf, type Fn } from "../capture/model.ts";
import { symbolById, twinOf } from "../labels/symbols.ts";

export type Layer = "WIRES" | "SYMBOLS" | "LABELS";
export type Prim =
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; layer: Layer }
  | { t: "text"; x: number; y: number; s: number; v: string; a?: "start" | "middle" | "end"; bold?: boolean; layer: Layer }
  | { t: "sym"; id: string; x: number; y: number; layer: Layer }
  | { t: "rect"; x: number; y: number; w: number; h: number; layer: Layer };

export interface Sheet { board: Board; w: number; h: number; prims: Prim[]; page: number }
export interface Words { supply: string; from: string; sheet: string; points: string; circuit: string }
type BoardItem = Board["items"][number] & { curve?: string };
export interface DiagramInput {
  boards: Board[]; circuits: Circuit[]; rcds: Rcd[];
  functions?: Fn[];
}

const COL = 24;
const GAP = 8;
const LEFT = 8;
const Y = { agcp: 12, bus: 30, ddr: 45, subBus: 60, mcbTop: 64, mcb: 72.5, mcbBottom: 81, box: 88, boxH: 18, ends: 112, row: 15 };

/** Text cut to fit a width at a size (an estimate: 0.55 em per character). */
export function fitText(v: string, maxW: number, s: number): string {
  const max = Math.max(1, Math.floor(maxW / (s * 0.55)));
  return v.length > max ? `${v.slice(0, Math.max(1, max - 1))}…` : v;
}
function wrap(v: string, maxW: number, s: number, lines: number): string[] {
  const max = Math.max(1, Math.floor(maxW / (s * 0.55)));
  const out: string[] = [];
  let cur = "";
  for (const w of v.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  const kept = out.slice(0, lines);
  if (out.length > lines) kept[lines - 1] = fitText(`${kept[lines - 1]} ${out.slice(lines).join(" ")}`, maxW, s);
  return kept.map((l) => fitText(l, maxW, s));
}

const KIND_SYMBOL: Record<string, string> = {
  socket: "nfc15100/socket-16a", light: "nfc15100/light-ceiling", switch: "nfc15100/switch-simple", outlet: "nfc15100/junction-box",
};
const TYPE_SYMBOL: Record<string, string> = {
  lighting: "nfc15100/light-ceiling", socket: "nfc15100/socket-16a", cooking: "nfc15100/hob", water_heater: "nfc15100/water-heater",
  heating: "nfc15100/box-heating", floor_heating: "nfc15100/box-heating", ev_charger: "nfc15100/box-irve",
};
/** The technical symbol of an end point: its function's, made technical; else its kind's; else a circuit end. */
export function endpointSymbol(e: Pick<Endpoint, "functions" | "kind">, fns: Fn[]): string {
  for (const code of e.functions) {
    const id = symbolOf(fns, code);
    if (!id) continue;
    const tech = id.startsWith("nfc15100/") ? id : twinOf(id);
    if (tech && symbolById(tech)) return tech;
  }
  return (e.kind && KIND_SYMBOL[e.kind]) || "nfc15100/circuit-end";
}

function rcdSymbol(r: Rcd): string {
  const ma = r.sensitivity === 300 ? 300 : 30;
  const t = String(r.rcdType ?? "A").toLowerCase();
  const id = `nfc15100/ddr-${ma}-${t}`;
  return symbolById(id) ? id : `nfc15100/ddr-${ma}-a`;
}

const section = (n?: number) => (n === undefined ? "" : `${String(n).replace(".", ",")} mm²`);

/** The sheets, the main board first and each sub-board after the board that feeds it. */
export function sheets(d: DiagramInput, words: Words): Sheet[] {
  const order: Board[] = [];
  const seen = new Set<string>();
  const visit = (b: Board) => {
    if (seen.has(b.id)) return;
    seen.add(b.id); order.push(b);
    for (const c of d.circuits.filter((x) => x.board === b.id && x.feeds)) {
      const sub = d.boards.find((x) => x.id === c.feeds);
      if (sub) visit(sub);
    }
  };
  const boards = d.boards.filter((b) => b.kind === "board");
  boards.filter((b) => !b.fedBy).forEach(visit);
  boards.forEach(visit);
  const pageOf = new Map(order.map((b, i) => [b.id, i + 1]));
  return order.map((b, i) => sheetOf(b, d, words, pageOf, i + 1));
}

function sheetOf(b: Board, d: DiagramInput, words: Words, pageOf: Map<string, number>, page: number): Sheet {
  const fns = d.functions ?? [];
  const P: Prim[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number) => P.push({ t: "line", x1, y1, x2, y2, layer: "WIRES" });
  const text = (x: number, y: number, s: number, v: string, o: { a?: "start" | "middle" | "end"; bold?: boolean } = {}) => {
    if (v) P.push({ t: "text", x, y, s, v, layer: "LABELS", ...o });
  };
  const sym = (id: string, x: number, y: number) => P.push({ t: "sym", id, x, y, layer: "SYMBOLS" });

  const byId = new Map(d.circuits.map((c) => [c.id, c]));
  const rcds = d.rcds.filter((r) => b.items.some((i) => i.id === r.id));
  const groups: Array<{ rcd?: Rcd; circuits: Circuit[] }> = rcds.map((rcd) => ({ rcd, circuits: rcd.circuits.map((id) => byId.get(id)).filter((c): c is Circuit => !!c) }));
  const under = new Set(groups.flatMap((g) => g.circuits.map((c) => c.id)));
  const direct = d.circuits.filter((c) => c.board === b.id && !under.has(c.id));
  if (direct.length) groups.push({ circuits: direct });

  let x = LEFT;
  let rows = 0;
  let no = 0;
  const cols: number[] = [];
  for (const g of groups) {
    const n = Math.max(g.circuits.length, g.rcd ? 2 : 1);
    const x0 = x + COL / 2;
    const xs = g.circuits.map((_, k) => x0 + k * COL);
    const mid = g.circuits.length ? (xs[0] + xs[xs.length - 1]) / 2 : x0;
    const top = g.rcd ? Y.subBus : Y.bus;
    if (g.rcd) {
      const r = g.rcd;
      line(mid, Y.bus, mid, Y.ddr - 10.5);
      sym(rcdSymbol(r), mid, Y.ddr);
      text(mid + 6.5, Y.ddr - 3, 2.2, r.label, { bold: true });
      if (!/mA/.test(r.label)) text(mid + 6.5, Y.ddr + 0.5, 1.9, [r.rating ? `${r.rating} A` : "", r.sensitivity ? `${r.sensitivity} mA` : "", r.rcdType ?? ""].filter(Boolean).join(" · "));
      line(mid, Y.ddr + 10.5, mid, Y.subBus);
      if (xs.length > 1) line(xs[0], Y.subBus, xs[xs.length - 1], Y.subBus);
    }
    g.circuits.forEach((c, k) => {
      const cx = xs[k];
      cols.push(cx);
      const brk = (b.items as BoardItem[]).find((i) => i.circuit === c.id && (i.kind === "breaker" || i.kind === "fuse"));
      const rating = c.rating ?? brk?.rating;
      line(cx, top, cx, Y.mcbTop);
      sym("nfc15100/mcb", cx, Y.mcb);
      text(cx + 4.5, Y.mcb - 1, 2.2, [rating ? `${rating} A` : "", brk?.curve ?? (c as Circuit).curve ?? ""].filter(Boolean).join(" "));
      if (c.phase === 3) text(cx + 4.5, Y.mcb + 2.2, 1.8, "3~");
      line(cx, Y.mcbBottom, cx, Y.box);
      text(cx + 1.2, Y.box - 2, 1.7, section(c.section));
      P.push({ t: "rect", x: cx - COL / 2 + 1, y: Y.box, w: COL - 2, h: Y.boxH, layer: "LABELS" });
      // numbered on the sheet: a circuit's id is the graph's, not for people
      text(cx, Y.box + 4, 2.4, `${words.circuit}${++no}`, { a: "middle", bold: true });
      wrap(c.label, COL - 4, 1.8, 3).forEach((l, j) => text(cx, Y.box + 8 + j * 2.6, 1.8, l, { a: "middle" }));

      if (c.feeds) {
        const sub = d.boards.find((x2) => x2.id === c.feeds);
        line(cx, Y.box + Y.boxH, cx, Y.ends);
        text(cx, Y.ends + 4, 2.2, `→ ${fitText(sub?.label ?? c.feeds, COL - 4, 2.2)}`, { a: "middle", bold: true });
        const pg = pageOf.get(c.feeds);
        if (pg) text(cx, Y.ends + 7, 1.8, `${words.sheet} ${pg}`, { a: "middle" });
        rows = Math.max(rows, 1);
        return;
      }
      const ends = c.endpoints ?? [];
      if (!ends.length) {
        line(cx, Y.box + Y.boxH, cx, Y.ends);
        sym(TYPE_SYMBOL[c.type ?? ""] ?? "nfc15100/circuit-end", cx, Y.ends + 5);
        if (c.points) text(cx, Y.ends + 11.5, 1.7, `${c.points} × ${words.points}`, { a: "middle" });
        if (c.appliance) text(cx, Y.ends + 14, 1.5, fitText(c.appliance, COL - 3, 1.5), { a: "middle" });
        rows = Math.max(rows, 1);
        return;
      }
      line(cx, Y.box + Y.boxH, cx, Y.ends);
      ends.forEach((e, j) => {
        const y = Y.ends + j * Y.row;
        if (j) line(cx, y - 1.5, cx, y);
        sym(endpointSymbol(e, fns), cx, y + 5);
        text(cx, y + 11.5, 1.7, fitText(e.label, COL - 3, 1.7), { a: "middle" });
        if (e.room) text(cx, y + 13.8, 1.4, fitText(e.room.label, COL - 3, 1.4), { a: "middle" });
      });
      rows = Math.max(rows, ends.length);
    });
    x += n * COL + GAP;
  }
  const w = Math.max(x - GAP + LEFT, 120);
  const busFrom = Math.min(LEFT + COL / 2, ...cols), busTo = Math.max(w - LEFT - COL / 2, ...cols);
  // the groups hang from the bus at their middle or their own column
  line(busFrom, Y.bus, busTo, Y.bus);
  const feedX = (busFrom + busTo) / 2;
  if (b.fedBy) {
    const c = byId.get(b.fedBy.circuit);
    const from = d.boards.find((x2) => x2.id === (b.fedBy?.from ?? c?.board));
    line(feedX, 8, feedX, Y.bus);
    text(feedX + 2, 6, 2.2, `${words.from} ${from?.label ?? ""}${c ? ` · ${c.label}` : ""}`.trim(), { bold: true });
    const pg = from ? pageOf.get(from.id) : undefined;
    if (pg) text(feedX + 2, 9.5, 1.8, `${words.sheet} ${pg}`);
  } else {
    const main = (b.items as BoardItem[]).find((i) => i.kind === "main_breaker");
    if (main) {
      sym("nfc15100/agcp", feedX, Y.agcp);
      text(feedX + 6.5, Y.agcp, 2.4, [main.rating ? `${main.rating} A` : "", main.poles ? `${main.poles}P` : ""].filter(Boolean).join(" "), { bold: true });
      line(feedX, Y.agcp + 11.5, feedX, Y.bus);
    } else {
      text(feedX + 2, 6, 2.2, words.supply, { bold: true });
      line(feedX, 8, feedX, Y.bus);
    }
  }
  const h = Y.ends + Math.max(rows, 1) * Y.row + 4;
  return { board: b, w, h, prims: P, page };
}
