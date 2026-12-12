/**
 * The circuit designer's pure parts (darkfactory ADR 0029/0030 plan, phase 4):
 * columns board → RCD → circuit → end points, what may snap where, and the
 * board op each drop becomes. The editor sends those ops into a planning
 * option, the same path as /boards; the cloud's rules (core board-shared) stay
 * the judge, this only keeps the obvious mistakes from being made.
 */
import type { Board, Circuit as BoardCircuit, Finding, Rcd } from "../boards/model";
import type { Fn, Lang } from "../capture/model";

export interface Endpoint { iri: string; id: string; label: string; kind?: string; functions: string[]; room?: { iri: string; label: string } }
export type Circuit = BoardCircuit & { endpoints?: Endpoint[]; curve?: string };
export interface Device { iri: string; id: string; label: string; types: string[]; functions: string[]; room?: { iri: string; label: string }; notes?: string; toVerify?: boolean }
export interface Loaded {
  id: string; kind: string; version: string; country?: string; edition?: string | null;
  boards: Board[]; circuits: Circuit[]; rcds: Rcd[]; findings: Finding[]; devices?: Device[];
  types?: { circuitTypes: string[]; functions?: Fn[]; endpointKinds?: string[]; curves?: string[]; rcdMaxCircuits?: number };
}
export type Op = { op: string; [k: string]: unknown };

/** What is held (dragged, or tapped on a phone) and where it may go. */
export type Held =
  | { kind: "device"; iri: string }
  | { kind: "endpoint"; iri: string; circuit: string }
  | { kind: "part"; code: string }
  | { kind: "circuit"; id: string; rcd?: string };
export type Target = { kind: "circuit"; id: string } | { kind: "rcd"; id: string } | { kind: "loose" };

export interface Column { board: Board; depth: number; rcds: Array<{ rcd: Rcd; circuits: Circuit[] }>; direct: Circuit[] }

/** Board by board (the main board, then each sub-board under the circuit that feeds it), RCD by RCD, the circuits below each. */
export function columns(d: Pick<Loaded, "boards" | "circuits" | "rcds">): Column[] {
  const byId = new Map(d.circuits.map((c) => [c.id, c]));
  const order: Array<{ b: Board; depth: number }> = [];
  const seen = new Set<string>();
  const visit = (b: Board, depth: number) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    order.push({ b, depth });
    for (const c of d.circuits.filter((x) => x.board === b.id && x.feeds)) {
      const sub = d.boards.find((x) => x.id === c.feeds);
      if (sub) visit(sub, depth + 1);
    }
  };
  for (const b of d.boards.filter((x) => x.kind === "board" && !x.fedBy)) visit(b, 0);
  for (const b of d.boards.filter((x) => x.kind === "board")) visit(b, 0);
  return order.map(({ b, depth }) => {
    const rcds = d.rcds.filter((r) => b.items.some((i) => i.id === r.id))
      .map((rcd) => ({ rcd, circuits: rcd.circuits.map((id) => byId.get(id)).filter((c): c is Circuit => !!c) }));
    const under = new Set(rcds.flatMap((r) => r.circuits.map((c) => c.id)));
    return { board: b, depth, rcds, direct: d.circuits.filter((c) => c.board === b.id && !under.has(c.id)) };
  });
}

/** The devices hanging on no circuit, room by room (those in no room last). */
export function loose(devices: Device[], circuits: Circuit[], noRoom: string): Array<{ room: string; label: string; devices: Device[] }> {
  const on = new Set(circuits.flatMap((c) => (c.endpoints ?? []).map((e) => e.iri)));
  const groups = new Map<string, { room: string; label: string; devices: Device[] }>();
  for (const d of devices.filter((x) => !on.has(x.iri))) {
    const k = d.room?.iri ?? "";
    if (!groups.has(k)) groups.set(k, { room: k, label: d.room?.label ?? noRoom, devices: [] });
    groups.get(k)!.devices.push(d);
  }
  return [...groups.values()].sort((a, b) => (a.room === "" ? 1 : b.room === "" ? -1 : a.label.localeCompare(b.label)));
}

/** The parts of the palette: device types that hang at a circuit's end, by their first level. */
export function palette(fns: Fn[]): Array<{ group: Fn; parts: Fn[] }> {
  return fns.filter((f) => f.level === 1)
    .map((group) => ({ group, parts: fns.filter((f) => f.level === 3 && f.endpoint && f.code.startsWith(`${group.code}/`)) }))
    .filter((g) => g.parts.length);
}

type FnWithCircuits = Fn & { circuits?: string[] };
/**
 * Does something doing these functions belong on a circuit of this type?
 * "fit" when a function names the type, "misfit" when the functions name
 * types and this is none of them, "any" when they say nothing (a fridge on a
 * socket circuit, a router).
 */
export function fit(fns: Fn[], functions: string[], type: string | undefined): "fit" | "misfit" | "any" {
  const hints = functions.flatMap((c) => (fns.find((f) => f.code === c) as FnWithCircuits | undefined)?.circuits ?? []);
  if (!hints.length || !type) return "any";
  return hints.includes(type) ? "fit" : "misfit";
}

export const isFeed = (c: Circuit) => c.type === "sub_board_feed" || !!c.feeds;

/** The functions of what is held, for the fit of each circuit. */
export function heldFunctions(h: Held | null, d: Loaded): string[] {
  if (!h) return [];
  if (h.kind === "part") return [h.code];
  if (h.kind === "device") return d.devices?.find((x) => x.iri === h.iri)?.functions ?? [];
  if (h.kind === "endpoint") return d.circuits.flatMap((c) => c.endpoints ?? []).find((e) => e.iri === h.iri)?.functions ?? [];
  return [];
}

/** May what is held go there? "" when it may, else why not (a key of cc.why.*). */
export function refusal(h: Held, t: Target, d: Loaded): string {
  const max = d.types?.rcdMaxCircuits ?? 8;
  if (h.kind === "circuit") {
    if (t.kind !== "rcd") return "circuitOnRcd";
    if (h.rcd === t.id) return "same";
    const c = d.circuits.find((x) => x.id === h.id);
    if (!c || isFeed(c)) return "feed";
    const r = d.rcds.find((x) => x.id === t.id);
    if (!r) return "gone";
    if (r.circuits.length >= max) return "rcdFull";
    return "";
  }
  if (t.kind === "rcd") return "endOnCircuit";
  if (t.kind === "loose") return h.kind === "endpoint" ? "" : "same";
  const c = d.circuits.find((x) => x.id === t.id);
  if (!c) return "gone";
  if (isFeed(c)) return "feed";
  if (h.kind === "endpoint" && h.circuit === t.id) return "same";
  return "";
}

/** The ops a drop makes. A new part gets its function's name and kind, in the room chosen. */
export function dropOps(h: Held, t: Target, d: Loaded, o: { room?: string; lang: Lang }): Op[] {
  if (refusal(h, t, d)) return [];
  const fns = d.types?.functions ?? [];
  if (h.kind === "circuit" && t.kind === "rcd") return [{ op: "moveCircuit", circuit: h.id, rcd: t.id }, { op: "layout" }];
  if (h.kind === "endpoint" && t.kind === "loose") return [{ op: "removeEndpoint", item: h.iri }];
  if (t.kind !== "circuit") return [];
  if (h.kind === "device") return [{ op: "addEndpoint", circuit: t.id, device: h.iri }];
  if (h.kind === "endpoint") return [{ op: "moveEndpoint", item: h.iri, circuit: t.id }];
  if (h.kind === "part") {
    const f = fns.find((x) => x.code === h.code);
    if (!f?.endpoint) return [];
    return [{ op: "addEndpoint", circuit: t.id, kind: f.endpoint, function: f.code, label: f.label[o.lang] || f.label.en, ...(o.room ? { room: o.room } : {}) }];
  }
  return [];
}

/** A new circuit's usual protection by type (rating A, section mm², curve); the norm's findings say the rest. */
export const CIRCUIT_DEFAULTS: Record<string, { rating: number; section: number; curve: string }> = {
  lighting: { rating: 16, section: 1.5, curve: "B" },
  socket: { rating: 16, section: 2.5, curve: "B" },
  cooking: { rating: 32, section: 6, curve: "B" },
  water_heater: { rating: 20, section: 2.5, curve: "B" },
  heating: { rating: 20, section: 2.5, curve: "B" },
  floor_heating: { rating: 16, section: 2.5, curve: "B" },
  ev_charger: { rating: 32, section: 6, curve: "C" },
  dedicated: { rating: 20, section: 2.5, curve: "B" },
};

/** The circuit type the held thing would want: its first function's first circuit type. */
export function wantedType(fns: Fn[], functions: string[]): string | undefined {
  for (const c of functions) {
    const t = (fns.find((f) => f.code === c) as FnWithCircuits | undefined)?.circuits?.[0];
    if (t) return t;
  }
  return undefined;
}

/** The findings about a circuit, its RCD, or anything hanging on it. */
export function findingsOf(all: Finding[], ids: string[]): Finding[] {
  const s = new Set(ids);
  return all.filter((f) => s.has(f.item));
}
