/**
 * A home's spaces on the page (darkfactory ADR 0025): the tree the
 * configurations function reads, the rules it sends, and the first-time
 * guide's answers as ops. Pure, so it is tested without a browser.
 */
export type Kind = "site" | "building" | "outdoor" | "level" | "room" | "zone";
export type Lang = "en" | "de" | "fr";
export type Value = string | number | boolean | Array<[number, number]>;
export interface Labels { en: string; de: string; fr: string }
export interface Field { iri: string; type: "string" | "boolean" | "integer" | "decimal" | "json"; label: Labels; plan?: true }
export interface SpaceClass { kind: Kind; label: Labels; group?: string; fields: Field[] }
export interface Rules { under: Record<Kind, Kind[]>; classes: Record<string, SpaceClass> }
export interface Located { iri: string; id: string; label: string; types: string[]; at?: [number, number]; /** The cabinet it is mounted on: drawn with it. */ on?: string }
export interface Opening { iri: string; id: string; cls: string; kind: "door" | "window"; label: string; at?: [number, number]; width?: number }
export interface SpaceNode {
  iri: string; id: string; cls: string; kind: Kind; label: string;
  /** Its number, <floor>.<running number>; outside is floor 0. */
  code?: string;
  fields: Record<string, Value>; plan?: Array<[number, number]>;
  children: SpaceNode[]; located: Located[]; openings?: Opening[]; /** The rooms a zone on a level spans, by IRI. */ spans?: string[]; proLevel?: string;
}
/** A parcel of the official cadastre on the site plan (ADR 0035): shown, never redrawn. */
export interface Parcel { iri: string; ref: string; label: string; m2?: number; outlines: Array<Array<[number, number]>>; source?: string; on?: string }
export interface Tree { site: SpaceNode | null; loose: SpaceNode[]; suggestions: Array<{ say: string; ops: Op[] }>; parcels?: Parcel[] }
export type Op =
  | { op: "add"; parent?: string; cls: string; label: string; fields?: Record<string, Value | null>; ref?: string }
  | { op: "set"; iri: string; fields: Record<string, Value | null> }
  | { op: "rename"; iri: string; label: string }
  | { op: "number"; iri: string; code: string }
  | { op: "retype"; iri: string; cls: string }
  | { op: "move"; iri: string; parent: string }
  | { op: "remove"; iri: string }
  | { op: "geometry"; iri: string; points: Array<[number, number]> | null }
  | { op: "span"; iri: string; rooms: string[] }
  | { op: "place"; iri: string; at: [number, number] | null }
  | { op: "addOpening"; room: string; cls: string; at: [number, number]; width?: number; label?: string; ref?: string }
  | { op: "moveOpening"; iri: string; at?: [number, number]; width?: number }
  | { op: "removeOpening"; iri: string }
  | { op: "removeParcel"; iri: string };

const NS: Record<string, string> = {
  dhc: "https://digitalhome.cloud/ontology#", rec: "https://w3id.org/rec#", brick: "https://brickschema.org/schema/Brick#",
};
export const long = (s: string) => { const m = /^([a-z]+):(.*)$/.exec(s); return m && NS[m[1]] ? NS[m[1]] + m[2] : s; };
export const short = (iri: string) => { for (const [p, ns] of Object.entries(NS)) if (iri.startsWith(ns)) return `${p}:${iri.slice(ns.length)}`; return iri; };

export const classOf = (rules: Rules | null, cls: string): SpaceClass | undefined => rules?.classes[long(cls)];
export const nameOf = (rules: Rules | null, cls: string, lang: Lang) => classOf(rules, cls)?.label[lang] ?? cls.replace(/^.*[:#/]/, "");

/** A space with its number: "0.3 Salon". */
export const numbered = (code: string | undefined, label: string) => (code ? `${code} ${label}` : label);

/** Every space, depth first, with its depth and its parent. */
export function flatten(t: Tree | null): Array<{ n: SpaceNode; depth: number; parent: SpaceNode | null }> {
  const out: Array<{ n: SpaceNode; depth: number; parent: SpaceNode | null }> = [];
  const walk = (n: SpaceNode, depth: number, parent: SpaceNode | null) => { out.push({ n, depth, parent }); n.children.forEach((c) => walk(c, depth + 1, n)); };
  if (t?.site) walk(t.site, 0, null);
  t?.loose.forEach((n) => walk(n, 0, null));
  return out;
}
export const find = (t: Tree | null, iri: string) => flatten(t).find((x) => x.n.iri === iri) ?? null;

/** The rooms and zones a thing can be in, for the pickers: a zone in a room as "Room · Zone", after its room. */
export const roomsAndZones = (t: Tree | null): Array<{ id: string; label: string; floor: string }> => {
  const all = flatten(t);
  return all.filter((x) => x.n.kind === "room" || x.n.kind === "zone").map(({ n, parent }) => {
    const host = parent?.kind === "room" ? parent : null;
    const up = host ? all.find((x) => x.n === host)?.parent : parent;
    return { id: n.id, label: numbered(n.code, host ? `${host.label} · ${n.label}` : n.label), floor: up?.kind === "level" ? up.label : "" };
  });
};

/** The room types a zone may become when it gets walls, in the page's language. */
export const roomTypes = (rules: Rules | null, lang: Lang) => (!rules ? [] : Object.entries(rules.classes).filter(([, c]) => c.kind === "room")
  .map(([iri, c]) => ({ cls: short(iri), name: c.label[lang] })).sort((a, b) => a.name.localeCompare(b.name, lang)));

/** The classes that may go under a space (or at the top), in the page's language. */
export function offered(rules: Rules | null, tree: Tree | null, under: SpaceNode | null, lang: Lang) {
  if (!rules) return [];
  const kinds: Kind[] = under ? rules.under[under.kind] : tree?.site ? rules.under.site : ["site"];
  return Object.entries(rules.classes).filter(([, c]) => kinds.includes(c.kind))
    .map(([iri, c]) => ({ cls: short(iri), kind: c.kind, name: c.label[lang] }))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, lang));
}
/** Other classes of the same kind, for a change of type. */
export const siblings = (rules: Rules | null, n: SpaceNode, lang: Lang) =>
  !rules ? [] : Object.entries(rules.classes).filter(([, c]) => c.kind === n.kind)
    .map(([iri, c]) => ({ cls: short(iri), name: c.label[lang] })).sort((a, b) => a.name.localeCompare(b.name, lang));
/** Where a space may move: every space whose kind takes it, but not itself or one inside it. */
export function targets(rules: Rules | null, tree: Tree | null, n: SpaceNode) {
  if (!rules) return [];
  const inside = new Set(flatten({ site: n, loose: [], suggestions: [] }).map((x) => x.n.iri));
  return flatten(tree).map((x) => x.n).filter((p) => !inside.has(p.iri) && rules.under[p.kind].includes(n.kind));
}

/** A form value as the field's type: "" clears it (null); a bad number is refused. */
export function fieldValue(f: Field, raw: string | boolean): Value | null {
  if (f.type === "boolean") return Boolean(raw);
  const s = String(raw).trim();
  if (!s) return null;
  if (f.type === "integer") { const v = Number(s); if (!Number.isInteger(v)) throw new Error(s); return v; }
  if (f.type === "decimal") { const v = Number(s.replace(",", ".")); if (!Number.isFinite(v)) throw new Error(s); return v; }
  return s;
}

/* -- the first-time guide ---------------------------------------------------- */

export interface GuideLevel { key: string; cls: string; label: string; number: number; rooms: string[] }
export interface Guide { home: string; house: string; building: string; levels: GuideLevel[]; outbuildings: string[]; outdoor: string[] }
/** An outbuilding (a shed, a greenhouse, a pool house), as opposed to a house. */
export const isOutbuilding = (rules: Rules | null, cls: string) => long(cls) === NS.dhc + "Outbuilding" || classOf(rules, cls)?.group === NS.dhc + "Outbuilding";

/** The levels a house of `above` storeys has, with a basement and an attic if wanted. */
export function guideLevels(above: number, basement: boolean, attic: boolean, names: { basement: string; ground: string; upper: (n: number) => string; attic: string }, keep: GuideLevel[] = []): GuideLevel[] {
  const out: GuideLevel[] = [];
  const old = (key: string) => keep.find((l) => l.key === key)?.rooms ?? [];
  if (basement) out.push({ key: "b", cls: "rec:BasementLevel", label: names.basement, number: -1, rooms: old("b") });
  for (let i = 0; i < Math.max(1, above); i++) out.push({ key: `u${i}`, cls: "rec:Level", label: i ? names.upper(i) : names.ground, number: i, rooms: old(`u${i}`) });
  if (attic) out.push({ key: "a", cls: "rec:RoofLevel", label: names.attic, number: Math.max(1, above), rooms: old("a") });
  return out;
}

/** The guide's answers as one list of ops: the home (unless there is one), the house, its levels and rooms, other buildings, outdoor areas. */
export function guideOps(g: Guide, tree: Tree | null, rules: Rules | null, lang: Lang): Op[] {
  const ops: Op[] = [];
  let site = tree?.site?.iri;
  if (!site) { ops.push({ op: "add", cls: "dhc:DigitalHome", label: g.home.trim() || "Home", ref: "site" }); site = "$site"; }
  ops.push({ op: "add", parent: site, cls: g.house, label: g.building.trim() || nameOf(rules, g.house, lang), ref: "house" });
  g.levels.forEach((l, i) => {
    ops.push({ op: "add", parent: "$house", cls: l.cls, label: l.label, fields: { "dhc:levelNumber": l.number }, ref: `l${i}` });
    const seen: Record<string, number> = {};
    for (const cls of l.rooms) {
      const name = nameOf(rules, cls, lang);
      const n = (seen[cls] = (seen[cls] ?? 0) + 1);
      const total = l.rooms.filter((c) => c === cls).length;
      ops.push({ op: "add", parent: `$l${i}`, cls, label: total > 1 ? `${name} ${n}` : name });
    }
  });
  for (const cls of g.outbuildings) ops.push({ op: "add", parent: site, cls, label: nameOf(rules, cls, lang) });
  for (const cls of g.outdoor) ops.push({ op: "add", parent: site, cls, label: nameOf(rules, cls, lang) });
  return ops;
}
