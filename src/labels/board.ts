/**
 * Board labels built from a home's configuration (darkfactory ADR 0024): the
 * pro edge's labels.py, ported. The configuration's Turtle is read as the pro
 * edge reads its design (designs.py design()): boards, their RCDs and the
 * circuits below them, the devices on each board, the points each circuit
 * feeds. The labels follow the board as it is built (dhp:row, dhp:slot), and
 * each becomes a label design, the same data the designer edits and the
 * print queue packs:
 *
 *   board  strips, one per board row, every module `module_mm` wide, a narrow
 *          device's name running upwards; a row wider than the paper (200 mm)
 *          is cut between two cells into pieces stuck end to end
 *   qr     70 × 37 mm, the item's ID card code, its name, rating and place
 *   tag    small QR stickers: the points first (inside their covers), then
 *          the board's devices in order
 *   cable  wrap-around labels, two per circuit: text on the first half, the
 *          blank half wraps over it; 2 × (π × the cable's outer diameter)
 *   blank  survey tags minted for the home, numbered T-01 …
 *
 * Pure (only n3 is imported), so it runs in the browser and under node --test.
 * Every size is in mm. A QR code opens the item's ID card in the Portal,
 * <portal>/id/?h=<homeId>&i=<item>, never the SmartHome ID (ADR 0018).
 */
import { Parser, Store } from "n3";

/** What is used of an n3 term (the Portal has no @types/n3). */
interface Term { value: string }

/* ------------------------------------------------------------- the graph -- */

const DHC = "https://digitalhome.cloud/ontology#";
const DHP = "https://digitalhome.cloud/pro#";
const REC = "https://w3id.org/rec#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

const CIRCUIT_TYPES: Record<string, string> = {
  CircuitType_Lighting: "lighting", CircuitType_Socket: "socket", CircuitType_Cooking: "cooking",
  CircuitType_WaterHeater: "water_heater", CircuitType_Heating: "heating", CircuitType_FloorHeating: "floor_heating",
  CircuitType_IRVE: "ev_charger", CircuitType_DedicatedAppliance: "dedicated",
};
/** A device's kind by its class, in the pro edge's order (designs.DEVICES). */
const DEVICE_CLASSES: Array<[string, string]> = [
  ["breaker", DHC + "ProtectionDevice"], ["contactor", DHC + "Contactor"], ["surge_protector", DHC + "SurgeProtector"],
  ["unidentified", DHP + "UnidentifiedDevice"], ["bell_transformer", DHP + "BellTransformer"],
];
const RCD_MODULES = 2;

export type Supply = "1N~230V" | "3N~400V" | "3~230V";

interface Item { id: string; label: string; room?: string; label_text?: string; label_short?: string; symbol?: string; phase_conductor?: string }
export interface Point extends Item { kind: string }
export interface Circuit extends Item {
  type: string; rated_current: number | null; cross_section: number | null; appliance: string; to_verify: boolean;
  modules: number; three_phase: boolean; row: number | null; slot: number | null; phase: string; point_list: Point[];
}
export interface Rcd extends Item {
  rated_current: number | null; sensitivity_ma: number | null; rcd_type: string; to_verify: boolean; circuits: Circuit[];
  modules: number; row: number | null; slot: number | null;
}
export interface Device extends Item {
  kind: string; rated_current: number | null; to_verify: boolean; modules: number; row: number | null; slot: number | null;
}
export interface Board extends Item { rows: number; modules_per_row: number; rcds: Rcd[]; circuits: Circuit[]; devices: Device[] }
export interface Design { supply: Supply; supplyGuessed: boolean; boards: Board[]; rooms: Array<{ id: string; label: string }> }

const local = (iri: string) => iri.slice(iri.lastIndexOf("/") + 1);

/** The configuration's Turtle as the pro edge's design view. The supply is not in the cloud's copy: given, else guessed from the phases. */
export function readDesign(ttl: string, supply?: Supply | ""): Design {
  const g = new Store(new Parser().parse(ttl));
  const one = (s: string, p: string): Term | undefined => g.getObjects(s, p, null)[0];
  const str = (s: string, p: string) => { const o = one(s, p); return o ? o.value : ""; };
  const num = (s: string, p: string): number | null => { const o = one(s, p); return o ? Number(o.value) : null; };
  const int = (s: string, p: string, dflt = 0) => { const o = one(s, p); return o ? parseInt(o.value, 10) : dflt; };
  const has = (s: string, p: string, o: string) => g.countQuads(s, p, o, null) > 0;
  const isA = (s: string, cls: string) => has(s, RDF_TYPE, cls);
  const yes = (s: string, p: string) => { const o = one(s, p); return !!o && (o.value === "true" || o.value === "1"); };
  const subjects = (p: string, o: string): string[] => [...new Set<string>(g.getSubjects(p, o, null).map((t: Term) => t.value))];
  const objects = (s: string, p: string): string[] => g.getObjects(s, p, null).map((t: Term) => t.value);
  const byStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

  const item = (n: string): Item => {
    const d: Item = { id: local(n), label: str(n, LABEL) };
    const room = one(n, REC + "locatedIn");
    if (room) d.room = local(room.value);
    for (const [p, k] of [["labelText", "label_text"], ["labelShort", "label_short"], ["symbol", "symbol"], ["phaseConductor", "phase_conductor"]] as const) {
      const v = one(n, DHP + p);
      if (v) d[k] = v.value;
    }
    return d;
  };
  const position = (n?: string) => {
    if (!n) return { row: null, slot: null };
    const r = one(n, DHP + "row");
    return r ? { row: parseInt(r.value, 10), slot: int(n, DHP + "slot") } : { row: null, slot: null };
  };
  const breakers = (c: string) => objects(c, DHC + "hasProtection").filter((p) => isA(p, DHC + "ProtectionDevice"));
  const rcdOf = (c: string) => objects(c, DHC + "hasProtection").find((p) => isA(p, DHC + "RCD"));
  const typeKey = (c: string) => {
    const t = one(c, DHC + "hasCircuitType");
    if (!t) return "";
    const name = t.value.slice(t.value.lastIndexOf("#") + 1);
    return CIRCUIT_TYPES[name] ?? name;
  };
  const deviceKind = (d: string) => {
    const k = one(d, DHP + "protectionKind");
    if (k) return k.value;
    return DEVICE_CLASSES.find(([, cls]) => isA(d, cls))?.[0] ?? "device";
  };
  const circuit = (c: string): Circuit => {
    const own = breakers(c);
    return {
      ...item(c), type: typeKey(c), rated_current: num(c, DHC + "ratedCurrent"), cross_section: num(c, DHC + "crossSection"),
      appliance: str(c, DHP + "appliance"), to_verify: yes(c, DHP + "toVerify"),
      modules: own.reduce((n, x) => n + int(x, DHP + "modules"), 0),
      three_phase: int(c, DHC + "phase", 1) === 3, ...position(own[0]), phase: "",
      point_list: subjects(DHP + "onCircuit", c).sort(byStr).map((p) => ({ ...item(p), kind: str(p, DHP + "kind") })),
    };
  };
  const byLabel = (a: string, b: string) => byStr(str(a, LABEL), str(b, LABEL));

  const boards: Board[] = [];
  for (const b of subjects(RDF_TYPE, DHC + "DistributionBoard").sort(byStr)) {
    const on = subjects(DHP + "onBoard", b);
    const rcds: Rcd[] = [];
    const loose = [...new Set(on.flatMap((x) => subjects(DHC + "hasProtection", x))
      .filter((c) => isA(c, DHC + "Circuit") && !rcdOf(c)))].sort(byLabel);
    for (const r of on.filter((x) => isA(x, DHC + "RCD")).sort(byStr)) {
      const circuits = subjects(DHC + "hasProtection", r).sort(byLabel).map(circuit);
      const rp = str(r, DHP + "phaseConductor");
      for (const c of circuits) c.phase = c.phase_conductor || rp;
      rcds.push({
        ...item(r), rated_current: num(r, DHC + "ratedCurrent"), sensitivity_ma: num(r, DHC + "sensitivityMA"),
        rcd_type: str(r, DHC + "rcdType"), to_verify: yes(r, DHP + "toVerify"), circuits,
        modules: int(r, DHP + "modules", RCD_MODULES), ...position(r),
      });
    }
    const devices: Device[] = [];
    for (const d of [...on].sort(byStr)) {
      if (isA(d, DHC + "RCD")) continue;
      const protects = subjects(DHC + "hasProtection", d).some((c) => isA(c, DHC + "Circuit"));
      if (protects) continue;
      devices.push({
        ...item(d), kind: deviceKind(d), rated_current: num(d, DHC + "ratedCurrent"), to_verify: yes(d, DHP + "toVerify"),
        modules: int(d, DHP + "modules"), ...position(d),
      });
    }
    boards.push({
      ...item(b), rows: int(b, DHP + "rows", 1), modules_per_row: int(b, DHP + "modulesPerRow", 13), rcds,
      circuits: loose.map((c) => { const x = circuit(c); return { ...x, phase: x.phase_conductor ?? "" }; }), devices,
    });
  }
  const rooms = subjects(RDF_TYPE, REC + "Room").map((r) => ({ id: local(r), label: str(r, LABEL) }));
  // the supply is the workspace's, which the cloud's copy leaves out: a phase on anything means three-phase
  const phased = g.getQuads(null, DHP + "phaseConductor", null, null).length > 0
    || boards.some((b) => [...b.rcds.flatMap((r) => r.circuits), ...b.circuits].some((c) => c.three_phase));
  return { supply: supply || (phased ? "3N~400V" : "1N~230V"), supplyGuessed: !supply, boards, rooms };
}

/* -------------------------------------------------------------- symbols --- */

/** The pro edge's pictograms (its symbols.py ids, kept in dhp:symbol) → the library's (ADR 0036): friendly icons first. */
export const PRO_SYMBOLS: Record<string, string> = {
  lighting: "friendly/light-ceiling", socket: "friendly/socket-16a", hob: "friendly/hob", oven: "friendly/oven",
  water_heater: "friendly/water-heater", washing_machine: "friendly/washing-machine", dishwasher: "friendly/dishwasher",
  dryer: "scene/appliances/wash-tumble-dry", fridge: "scene/appliances/fridge", heating: "friendly/box-heating",
  floor_heating: "scene/ventilation/temperature", heat_pump: "scene/ventilation/air-conditioning", ev_charger: "friendly/box-irve",
  ventilation: "friendly/vmc", shutters: "friendly/roller-shutter", outdoor: "scene/garden/tree", garage: "scene/home/car",
  bell: "friendly/bell", network: "friendly/socket-rj45", solar: "scene/weather/sun", switch: "friendly/switch-simple",
  outlet: "friendly/junction-box", rcd: "friendly/ddr-30-a", breaker: "friendly/mcb", main_breaker: "friendly/agcp",
  surge: "friendly/spd", contactor: "friendly/contactor",
};
const BY_TYPE: Record<string, string> = { lighting: "lighting", socket: "socket", cooking: "hob", water_heater: "water_heater",
  heating: "heating", floor_heating: "floor_heating", ev_charger: "ev_charger" };
const BY_APPLIANCE: Record<string, string> = { washing_machine: "washing_machine", dishwasher: "dishwasher", dryer: "dryer",
  hob: "hob", oven: "oven", cooker: "hob", fridge: "fridge", freezer: "fridge", heat_pump: "heat_pump", ev_charger: "ev_charger",
  water_heater: "water_heater", vmc: "ventilation", ventilation: "ventilation", shutters: "shutters", boiler: "water_heater" };
const BY_DEVICE: Record<string, string> = { rcd: "rcd", breaker: "breaker", fuse: "breaker", main_breaker: "main_breaker",
  surge_protector: "surge", contactor: "contactor", bell_transformer: "bell", unidentified: "unknown" };
const BY_POINT: Record<string, string> = { socket: "socket", light: "lighting", switch: "switch", outlet: "outlet" };

/** The pro edge's symbols.default_for: what a label shows when no symbol was chosen. */
export function defaultFor(kind: string, circuitType = "", appliance = "", pointKind = ""): string {
  if (kind === "point") return BY_POINT[pointKind] || BY_APPLIANCE[appliance] || BY_TYPE[circuitType] || "unknown";
  if (kind === "circuit") return BY_APPLIANCE[appliance] || BY_TYPE[circuitType] || (circuitType === "dedicated" ? "socket" : "unknown");
  return BY_DEVICE[kind] ?? "unknown";
}
/** A dhp:symbol or default, as a library id: a library id stays, a pro edge id is mapped, else none. */
export const librarySymbol = (id: string) => (id.includes("/") ? id : PRO_SYMBOLS[id] ?? "");

/* --------------------------------------------------------------- labels --- */

const n = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? `? ${unit}` : `${+v.toFixed(3)} ${unit}`);

export interface Lab {
  board: string; board_tag: string; board_id: string; item: string; kind: string; modules: number;
  title: string; name: string; short: string; detail: string; symbol: string; text_set: boolean;
  phase: string; row: number | null; slot: number | null; to_verify: boolean;
  rated_current?: number | null; cross_section?: number | null; three_phase?: boolean;
}

/** labels.py board_labels: each RCD and its circuits, the circuits below no RCD, then the other devices. */
export function boardLabels(d: Design): Lab[] {
  const out: Lab[] = [];
  const add = (b: Board, x: Item & { row: number | null; slot: number | null; to_verify: boolean }, kind: string, modules: number,
    short: string, detail: string, sym: string, phase: string, extra: Partial<Lab> = {}) => {
    out.push({
      board: b.label, board_tag: b.label_short || "", board_id: b.id, item: x.id, kind, modules: Math.max(1, modules || 1),
      title: x.label_text || x.label, name: x.label, short: x.label_short || short, detail,
      symbol: x.symbol || sym, text_set: !!(x.label_text || x.label_short), phase,
      row: x.row, slot: x.slot, to_verify: x.to_verify, ...extra,
    });
  };
  const circuit = (b: Board, c: Circuit, upstream: string) =>
    add(b, c, "circuit", c.modules || 1, n(c.rated_current, "A"),
      `${n(c.rated_current, "A")} · ${n(c.cross_section, "mm²")}${upstream ? ` · ${upstream}` : ""}`,
      defaultFor("circuit", c.type, c.appliance), c.phase || c.phase_conductor || "",
      { rated_current: c.rated_current, cross_section: c.cross_section, three_phase: c.three_phase });
  for (const b of d.boards) {
    for (const r of b.rcds) {
      add(b, r, "rcd", r.modules || 2, `${n(r.sensitivity_ma, "mA")} ${r.rcd_type || "?"}`,
        `${n(r.rated_current, "A")} · ${n(r.sensitivity_ma, "mA")} · type ${r.rcd_type || "?"}`, defaultFor("rcd"), r.phase_conductor || "");
      for (const c of r.circuits) circuit(b, c, r.label);
    }
    for (const c of b.circuits) circuit(b, c, "");
    for (const x of b.devices) {
      if (!x.modules) continue;                       // upstream of the board (a main breaker): no place on it
      const rc = x.rated_current;
      add(b, x, x.kind, x.modules, rc !== null ? `${+rc.toFixed(3)} A` : "", rc !== null ? `${+rc.toFixed(3)} A` : x.kind.replace(/_/g, " "),
        defaultFor(x.kind), x.phase_conductor || "");
    }
  }
  return out;
}

export interface Cell extends Partial<Lab> { free?: boolean; start: number; width: number; first: number | null; last: number | null; placed?: boolean }
export interface LaidBoard { board: string; board_id: string; per: number; rows: Array<{ row: number; cells: Cell[]; overflow: boolean }> }

/** labels.py layout: every board as built; devices whose position was not read fill the first gap that fits. */
export function layout(d: Design): LaidBoard[] {
  const labels = boardLabels(d);
  return d.boards.map((b) => {
    const per = b.modules_per_row, nrows = b.rows;
    const taken: Array<Array<string | null>> = Array.from({ length: nrows }, () => Array(per).fill(null));
    const rows: Cell[][] = Array.from({ length: nrows }, () => []);
    const mine = labels.filter((x) => x.board_id === b.id);
    const put = (r: number, s: number, lab: Lab, placed: boolean) => {
      for (let k = s; k < s + lab.modules; k++) taken[r][k] = lab.item;
      rows[r].push({ ...lab, start: s + 1, width: lab.modules, placed, first: null, last: null });
    };
    const fits = (r: number, s: number, w: number) => s + w <= per && taken[r].slice(s, s + w).every((x) => x === null);
    const waiting: Lab[] = [];
    for (const lab of mine) {
      const r = lab.row, s = lab.slot;
      if (r && s && r >= 1 && r <= nrows && fits(r - 1, s - 1, lab.modules)) put(r - 1, s - 1, lab, true);
      else waiting.push(lab);
    }
    const overflow: Lab[] = [];
    for (const lab of waiting) {
      let spot: [number, number] | null = null;
      for (let r = 0; r < nrows && !spot; r++) for (let s = 0; s < per; s++) if (fits(r, s, lab.modules)) { spot = [r, s]; break; }
      if (spot) put(spot[0], spot[1], lab, false); else overflow.push(lab);
    }
    const out: LaidBoard["rows"] = [];
    for (let r = 0; r < nrows; r++) {
      const cells = rows[r].sort((a, b2) => a.start - b2.start);
      const filled: Cell[] = [];
      let pos = 1;
      for (const c of [...cells, null]) {
        const end = c ? c.start : per + 1;
        if (end > pos) filled.push({ free: true, start: pos, width: end - pos, first: null, last: null });
        if (c) { filled.push(c); pos = c.start + c.width; }
      }
      for (const c of filled) { c.first = r * per + c.start; c.last = c.first + c.width - 1; }
      out.push({ row: r + 1, cells: filled, overflow: false });
    }
    if (overflow.length) {
      let pos = 1;
      out.push({ row: nrows + 1, overflow: true, cells: overflow.map((lab) => {
        const c: Cell = { ...lab, start: pos, width: lab.modules, placed: false, first: null, last: null };
        pos += lab.modules;
        return c;
      }) });
    }
    return { board: b.label, board_id: b.id, per, rows: out };
  });
}

/** "7", "17–19", or "" off the board. */
export const numbers = (c: { first: number | null; last: number | null }) =>
  !c.first ? "" : c.first === c.last ? String(c.first) : `${c.first}–${c.last}`;

/** "L1", "L1-L2", "L1-L2-L3" */
export const phaseText = (p: string) => (p ? p.match(/.{1,2}/g)!.join("-") : "");
export const threePhase = (d: Design) => d.supply === "3N~400V" || d.supply === "3~230V";

export interface PointLab { item: string; title: string; room: string; circuit: string; number: string; phase: string; symbol: string; board_tag: string; to_verify: boolean }

/** labels.py point_labels: a label per point, with its room, and the module number and phase of its circuit. */
export function pointLabels(d: Design): PointLab[] {
  const rooms = new Map(d.rooms.map((r) => [r.id, r.label]));
  const where = new Map<string, Cell>();
  for (const b of layout(d)) for (const r of b.rows) for (const c of r.cells) if (!c.free && c.item) where.set(c.item, c);
  const out: PointLab[] = [];
  for (const b of d.boards) {
    for (const c of [...b.rcds.flatMap((r) => r.circuits), ...b.circuits]) {
      const cell = where.get(c.id);
      for (const p of c.point_list) {
        out.push({
          item: p.id, title: p.label_text || p.label, room: rooms.get(p.room ?? "") ?? "", circuit: c.label,
          number: cell ? numbers(cell) : "", phase: c.phase || c.phase_conductor || "", board_tag: b.label_short || "",
          symbol: p.symbol || defaultFor("point", c.type, c.appliance, p.kind), to_verify: c.to_verify,
        });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------- settings --- */

export type Kind = "board" | "qr" | "tag" | "cable" | "blank";
export interface Settings {
  kind: Kind; module_mm: number; strip_h: number; font_pt: number; cable_h: number; cable_d: number; tag_mm: number;
  show_symbol: boolean; show_phase: boolean; show_number: boolean; boards: string[]; items: string[]; supply: Supply | "";
}
export const DEFAULTS: Settings = {
  kind: "board", module_mm: 17.5, strip_h: 30, font_pt: 7.5, cable_h: 19, cable_d: 0, tag_mm: 20,
  show_symbol: true, show_phase: true, show_number: true, boards: [], items: [], supply: "",
};
const RANGES: Array<[keyof Settings, number, number]> = [
  ["module_mm", 9, 27], ["strip_h", 10, 60], ["font_pt", 5, 14], ["cable_h", 9, 40], ["cable_d", 0, 40], ["tag_mm", 12, 30],
];
/** labels.py clean_settings: numbers in range, kinds known. */
export function cleanSettings(s: Partial<Settings>): Settings {
  const out: Settings = { ...DEFAULTS };
  out.kind = (["board", "qr", "tag", "cable", "blank"] as Kind[]).includes(s.kind as Kind) ? (s.kind as Kind) : "board";
  for (const [k, lo, hi] of RANGES) {
    const v = Number(s[k] ?? DEFAULTS[k]);
    if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`${k} is ${lo} to ${hi}`);
    (out as unknown as Record<string, number>)[k] = v;
  }
  for (const k of ["show_symbol", "show_phase", "show_number"] as const) out[k] = s[k] === undefined ? true : !!s[k];
  for (const k of ["boards", "items"] as const) out[k] = Array.isArray(s[k]) ? (s[k] as string[]).filter((x) => typeof x === "string").slice(0, 500) : [];
  out.supply = (["1N~230V", "3N~400V", "3~230V"] as const).includes(s.supply as Supply) ? (s.supply as Supply) : "";
  return out;
}

/* -------------------------------------------------------------- designs --- */

/** A label design as the labels function keeps it (store.ts in core). */
export type El =
  | { t: "text"; x: number; y: number; text: string; size: number; bold?: boolean; align?: "start" | "middle" | "end"; rot?: number }
  | { t: "symbol"; x: number; y: number; id: string; size: number }
  | { t: "qr"; x: number; y: number; size: number; data: string }
  | { t: "line"; x: number; y: number; x2: number; y2: number; w: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; line: number; fill?: string };
export interface LabelDesign { name: string; w: number; h: number; r: number; els: El[] }

export const PT = 0.3528;                       // one point in mm
const CHAR_EM = 0.55;                           // an average character's width, in em
/** Widest label the print queue packs: A4 less 5 mm each side. */
export const MAX_W = 200;
/** IEC 60445: the line conductors' colours, as the labels function's fixed fills. */
const PHASE_FILL: Record<string, string> = { L1: "#7b4a21", L2: "#111111", L3: "#8c8c8c" };
const r1 = (v: number) => Math.round(v * 10) / 10;
const clip = (t: string, chars: number) => (t.length <= chars ? t : `${t.slice(0, Math.max(1, chars - 1))}…`);
/** How many characters of `pt` fit in `mm`. */
const fit = (mm: number, pt: number) => Math.max(1, Math.floor(mm / (pt * PT * CHAR_EM)));
/** Split into at most two lines of `chars`, on a space where possible. */
function twoLines(t: string, chars: number): string[] {
  if (t.length <= chars) return [t];
  const cut = t.lastIndexOf(" ", chars);
  const at = cut > chars / 3 ? cut : chars;
  return [t.slice(0, at).trim(), clip(t.slice(at).trim(), chars)];
}
const text = (x: number, y: number, t: string, pt: number, o: { bold?: boolean; align?: "start" | "middle" | "end"; rot?: number } = {}): El =>
  ({ t: "text", x: r1(x), y: r1(y), text: t.slice(0, 200), size: r1(Math.max(1, pt * PT)), ...(o.bold ? { bold: true } : {}),
    ...(o.align && o.align !== "start" ? { align: o.align } : {}), ...(o.rot ? { rot: o.rot } : {}) });

export interface Cards { site: string; homeId: string }
export const cardUrl = (c: Cards, item: string) =>
  `${c.site.replace(/\/$/, "")}/id/?${new URLSearchParams({ h: c.homeId, i: item })}`;
export const blankUrl = (c: Cards, tag: string) => `${c.site.replace(/\/$/, "")}/id/?${new URLSearchParams({ t: tag })}`;
const shortUrl = (u: string) => u.replace(/^[a-z]+:\/\//, "");

export interface Strip { board: string; row: number; overflow: boolean; part: string; width: number; cells: Array<Cell & { mm: number }> }

/** labels.py strips: one strip per board row; a row wider than `max` is cut between two cells (blanks module by module). */
export function strips(d: Design, moduleMm = DEFAULTS.module_mm, max = MAX_W, only: string[] = []): Strip[] {
  const out: Strip[] = [];
  for (const b of layout(d)) {
    if (only.length && !only.includes(b.board_id)) continue;
    for (const row of b.rows) {
      let cells = row.cells.map((c) => ({ ...c, mm: c.width * moduleMm }));
      const head = { board: b.board, row: row.row, overflow: row.overflow };
      const total = cells.reduce((s, c) => s + c.mm, 0);
      if (total <= max + 1e-6) { out.push({ ...head, cells, width: total, part: "" }); continue; }
      cells = cells.flatMap((c) => (c.free ? Array.from({ length: c.width }, (_, i) => ({
        ...c, width: 1, mm: moduleMm, start: c.start + i, first: c.first ? c.first + i : null, last: c.first ? c.first + i : null,
      })) : [c]));
      let piece: typeof cells = [], w = 0, k = 1;
      for (const c of cells) {
        if (w + c.mm > max + 1e-6 && piece.length) { out.push({ ...head, cells: piece, width: w, part: ` (${k})` }); piece = []; w = 0; k++; }
        piece.push(c); w += c.mm;
      }
      out.push({ ...head, cells: piece, width: w, part: ` (${k})` });
    }
  }
  return out;
}

/** One strip as a label: cells with their number, symbol, name, value and phase bar, divided by lines. */
function stripDesign(st: Strip, s: Settings, three: boolean): LabelDesign {
  const h = s.strip_h, els: El[] = [{ t: "rect", x: 0, y: 0, w: r1(st.width), h, line: 0.25 }];
  let x = 0;
  const symMm = Math.min(6, s.module_mm - 3);
  const numPt = 6, valPt = 7;
  for (const c of st.cells) {
    const w = c.mm, mid = x + w / 2;
    if (x > 0) els.push({ t: "line", x: r1(x), y: 0, x2: r1(x), y2: h, w: 0.25 });
    if (c.free) {
      if (s.show_number && c.first) for (let k = 0; k <= (c.last ?? c.first) - c.first; k++)
        els.push(text(x + (k + 0.5) * s.module_mm, 0.7 + numPt * PT, String(c.first + k), numPt, { align: "middle" }));
      x += w; continue;
    }
    let top = 0.7;
    const num = (s.show_number ? numbers(c) : "") + (c.to_verify ? " ?" : "");
    if (num) { els.push(text(mid, top + numPt * PT, num, numPt, { align: "middle", bold: true })); }
    top += numPt * PT + 0.5;
    const sym = s.show_symbol ? librarySymbol(c.symbol || "") : "";
    if (sym) { els.push({ t: "symbol", x: r1(mid - symMm / 2), y: r1(top), id: sym, size: r1(symMm) }); top += symMm + 0.5; }
    // from the bottom: the phase bar, then the value
    let bottom = h - 0.7;
    const ph = three && s.show_phase ? (c.phase || "").match(/.{1,2}/g) ?? [] : [];
    if (ph.length) {
      const barW = c.modules === 1 ? w - 1.2 : 5, bx = mid - barW / 2;
      ph.forEach((p, i) => els.push({ t: "rect", x: r1(bx + (i * barW) / ph.length), y: r1(bottom - 1.6), w: r1(barW / ph.length), h: 1.6, line: 0,
        fill: PHASE_FILL[p] ?? "#111111" }));
      if ((c.modules ?? 1) > 1) els.push(text(bx + barW + 0.6, bottom, phaseText(c.phase || ""), 5, { bold: true }));
      bottom -= 2.2;
    }
    const val = (c.short || "") + (c.placed ? "" : " ?");
    if (val.trim()) { els.push(text(mid, bottom, clip(val.trim(), fit(w - 1, valPt)), valPt, { align: "middle", bold: true })); bottom -= valPt * PT + 0.6; }
    const name = c.title || "";
    if (name) {
      if (c.modules === 1) {
        // upright, reading upwards, as on a handwritten strip
        const room = Math.max(2, bottom - top);
        // the designer turns a text about its box's centre, which sits 0.3 × size above the baseline
        const pt = s.font_pt - 0.5;
        els.push(text(mid, top + room / 2 + 0.3 * pt * PT, clip(name, fit(room, pt)), pt, { align: "middle", rot: 270 }));
      } else {
        const lines = twoLines(name, fit(w - 1.5, s.font_pt));
        const lh = s.font_pt * PT * 1.1, y0 = top + (bottom - top - lh * lines.length) / 2 + lh * 0.8;
        lines.forEach((l, i) => els.push(text(mid, y0 + i * lh, l, s.font_pt, { align: "middle" })));
      }
    }
    x += w;
  }
  const where = st.overflow ? "not on the board yet" : `row ${st.row}${st.part}`;
  return { name: `${st.board} · ${where}`, w: r1(st.width), h, r: 0, els };
}

/** labels.py cable_od: outer diameters of sheathed cable, by cores and section, rounded up. */
const CABLE_OD: Record<number, Record<number, number>> = {
  3: { 1.5: 8.5, 2.5: 9.5, 4: 11.0, 6: 12.5, 10: 15.0, 16: 17.5 },
  4: { 1.5: 9.0, 2.5: 10.5, 4: 12.0, 6: 13.5, 10: 16.5, 16: 19.0 },
  5: { 1.5: 10.0, 2.5: 11.5, 4: 13.5, 6: 15.0, 10: 18.0, 16: 21.0 },
};
export function cableOd(cores: number, section: number | null): number {
  const t = CABLE_OD[cores] ?? CABLE_OD[cores > 5 ? 5 : 3];
  if (section === null || section === undefined) return t[2.5];
  const secs = Object.keys(t).map(Number).sort((a, b) => a - b);
  for (const sec of secs) if (section <= sec) return t[sec];
  return t[secs[secs.length - 1]];
}
const CABLE_OVERLAP = 4;

export interface CableLab { item: string; end: "board" | "load"; id: string; title: string; cable: string; rating: string; phase: string; symbol: string; diameter: number; text_len: number; length: number; height: number }

/** labels.py cable_labels: two per circuit; length = 2 × (π × diameter + overlap / 2). */
export function cableLabels(d: Design, s: Settings): CableLab[] {
  const three = threePhase(d);
  const out: CableLab[] = [];
  let order = 0;
  for (const b of layout(d)) for (const row of b.rows) for (const c of row.cells) {
    if (c.free || c.kind !== "circuit") continue;
    order++;
    const cores = c.three_phase ? (d.supply === "3~230V" ? 4 : 5) : 3;
    const sec = c.cross_section ?? null;
    const dia = s.cable_d || cableOd(cores, sec);
    const textLen = r1(Math.PI * dia + CABLE_OVERLAP / 2);
    const num = numbers(c) || `#${order}`;
    const ident = c.board_tag ? `${c.board_tag} · ${num}` : num;
    for (const end of ["board", "load"] as const) out.push({
      item: c.item!, end, id: ident, title: c.title || "", cable: sec !== null ? `${cores}G${+sec.toFixed(3)}` : `${cores}G?`,
      rating: c.short || "", phase: three ? phaseText(c.phase || "") : "", symbol: c.symbol || "",
      diameter: dia, text_len: textLen, length: r1(2 * textLen), height: s.cable_h,
    });
  }
  return out;
}

function cableDesign(l: CableLab, s: Settings): LabelDesign {
  const pt = s.font_pt, w = Math.min(MAX_W, l.length), tw = Math.min(l.text_len, w), h = l.height;
  const els: El[] = [{ t: "rect", x: 0, y: 0, w, h, line: 0.2 }, { t: "line", x: r1(tw), y: 0, x2: r1(tw), y2: h, w: 0.15 }];
  const chars = fit(tw - 2.4, pt);
  const lh = pt * PT * 1.15;
  let y = (h - 3 * lh) / 2 + lh * 0.8;
  let x0 = 1.2;
  const sym = s.show_symbol ? librarySymbol(l.symbol) : "";
  if (sym) { els.push({ t: "symbol", x: 1.2, y: r1(y - 3), id: sym, size: 3.6 }); x0 = 5.4; }
  els.push(text(x0, y, clip(l.id, fit(tw - x0 - 8, pt)), pt, { bold: true }));
  els.push(text(tw - 1.2, y, l.end === "board" ? "→ board" : "→ load", 5, { align: "end" }));
  y += lh;
  els.push(text(1.2, y, clip(l.title, chars), pt));
  y += lh;
  const ph = l.phase && s.show_phase ? ` · ${l.phase}` : "";
  els.push(text(1.2, y, clip(`${l.cable} · ${l.rating}${ph}`, fit(tw - 2.4, Math.max(5, pt - 1.5))), Math.max(5, pt - 1.5)));
  return { name: `${l.id} ${l.end === "board" ? "→ board" : "→ load"}`, w: r1(w), h, r: 0, els };
}

/** The 70 × 37 QR label of an item on a board (labels.py _grid_sheets). */
function qrDesign(c: Cell, cards: Cards): LabelDesign {
  const url = cardUrl(cards, c.item!);
  const where = numbers(c);
  const small = `${c.board}${where ? ` · ${c.placed ? "№" : "≈ №"} ${where}` : ""}${c.to_verify ? " · to verify" : ""}`;
  const tx = 30, chars = (pt: number) => fit(70 - tx - 3, pt);
  const title = twoLines(c.title || "", chars(11));
  const els: El[] = [
    { t: "qr", x: 3, y: 3, size: 24, data: url },
    text(3, 30.5, clip(shortUrl(url), fit(26, 3.6)), 3.6),
  ];
  let y = 9;
  for (const l of title) { els.push(text(tx, y, l, 11, { bold: true })); y += 11 * PT * 1.15; }
  y += 1;
  els.push(text(tx, y, clip(c.detail || "", chars(8)), 8)); y += 8 * PT * 1.3;
  els.push(text(tx, y, clip(small, chars(7)), 7));
  return { name: c.title || c.item!, w: 70, h: 37, r: 0, els };
}

/** A small QR tag (labels.py _tag_sheets): the code, its address, two short lines. */
function tagDesign(item: string, title: string, line2: string, cards: Cards, q: number): LabelDesign {
  const w = q + 4, h = q + 12, url = cardUrl(cards, item);
  return { name: title || item, w, h, r: 0, els: [
    { t: "qr", x: 2, y: 1, size: q, data: url },
    text(w / 2, q + 2.6, clip(shortUrl(url), fit(w - 1, 3.2)), 3.2, { align: "middle" }),
    text(w / 2, q + 5.6, clip(title, fit(w - 2, 6)), 6, { align: "middle", bold: true }),
    text(w / 2, q + 8.4, clip(line2, fit(w - 2, 5)), 5, { align: "middle" }),
  ] };
}

/** A blank survey tag: the code names only the tag, and its serial (T-07) counts a sheet. */
export function blankDesign(tagId: string, serial: number, cards: Cards, q = DEFAULTS.tag_mm): LabelDesign {
  const w = q + 4, h = q + 9;
  return { name: `T-${String(serial).padStart(2, "0")}`, w, h, r: 0, els: [
    { t: "qr", x: 2, y: 1, size: q, data: blankUrl(cards, tagId) },
    text(w / 2, q + 5.5, `T-${String(serial).padStart(2, "0")}`, 7, { align: "middle", bold: true }),
  ] };
}

export interface Warning { item: string; title: string; code: string; text: string }

/** labels.py warnings, the ones a printed label shows: not placed, no rating, to verify, no phase, too long, the same twice. */
export function warnings(d: Design, s: Settings): Warning[] {
  const out: Warning[] = [];
  const seen = new Set<string>();
  const char = s.font_pt * PT * CHAR_EM;
  for (const b of layout(d)) for (const r of b.rows) for (const c of r.cells) {
    if (c.free) continue;
    const w = (code: string, t: string) => out.push({ item: c.item!, title: c.title || "", code, text: t });
    const room = c.modules === 1 ? (s.strip_h - 4 - (s.show_symbol ? 6 : 0) - 3) / char : (2 * (c.modules! * s.module_mm - 1.5)) / char;
    if ((c.title || "").length > room) w("too_long", `${(c.title || "").length} characters; about ${Math.floor(room)} fit at ${s.font_pt} pt`);
    if (c.kind === "circuit" && (c.rated_current ?? null) === null && !c.text_set) w("no_rating", "rating not read: the label says “? A”");
    if (c.to_verify) w("to_verify", "marked to verify on site");
    if (threePhase(d) && (c.kind === "circuit" || c.kind === "rcd") && !c.phase) w("no_phase", "no phase on a three-phase supply");
    const key = `${c.board_id}|${(c.title || "").trim().toLowerCase()}`;
    if (seen.has(key)) w("duplicate", "says the same as another label on this board");
    seen.add(key);
    if (c.first === null || !c.placed) w("position", "position on the board not read");
  }
  return out;
}

/**
 * The labels of one kind, as designs for a folder. `cards` is where the QR
 * codes point (the Portal and the home's homeId); without it there are no
 * QR, tag or blank labels. `blanks`: the minted tags, [{tagId, n}].
 */
export function designsFor(d: Design, settings: Partial<Settings>, cards: Cards | null,
  blanks: Array<{ tagId: string; n: number }> = []): LabelDesign[] {
  const s = cleanSettings(settings);
  const three = threePhase(d);
  const picked = new Set(s.items);
  const onBoards = (bId?: string) => !s.boards.length || (bId !== undefined && s.boards.includes(bId));
  const cells = layout(d).filter((b) => onBoards(b.board_id)).flatMap((b) => b.rows.flatMap((r) => r.cells))
    .filter((c) => !c.free && (!picked.size || picked.has(c.item!)));
  switch (s.kind) {
    case "board": return strips(d, s.module_mm, MAX_W, s.boards).map((st) => stripDesign(st, s, three));
    case "cable": return cableLabels(d, s).filter((l) => !picked.size || picked.has(l.item)).map((l) => cableDesign(l, s));
    case "qr": return cards ? cells.map((c) => qrDesign(c, cards)) : [];
    case "tag": {
      if (!cards) return [];
      const points = pointLabels(d).filter((p) => !picked.size || picked.has(p.item))
        .map((p) => tagDesign(p.item, p.title, [p.board_tag, p.number, three ? phaseText(p.phase) : ""].filter(Boolean).join(" · ") || p.room, cards, s.tag_mm));
      const devices = cells.map((c) => tagDesign(c.item!, c.title || "",
        [c.board_tag, numbers(c), three ? phaseText(c.phase || "") : ""].filter(Boolean).join(" · "), cards, s.tag_mm));
      return [...points, ...devices];
    }
    case "blank": return cards ? blanks.map((t) => blankDesign(t.tagId, t.n, cards, s.tag_mm)) : [];
  }
}
