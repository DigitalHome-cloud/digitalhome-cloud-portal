/**
 * Recording a home's as-is on a phone (darkfactory ADR 0029): the pure parts
 * of the walk — the function menu (at most three levels, "other" on each),
 * the rooms grouped by floor with the walk's own new rooms, and an entry as
 * the capture endpoint takes it. The vocabulary itself comes from the cloud
 * (core schema/skos/capture-functions.ttl), with the phone's first answer.
 */

export type Lang = "en" | "de" | "fr";
export type Words = Record<Lang, string>;
export interface Fn { code: string; level: number; label: Words; class?: string; symbol?: string; endpoint?: string }
export interface Room { iri: string; label: string; /** Its number, <floor>.<running number>. */ code?: string; cls: string; level?: string; levelLabel?: string; building?: string }
export interface Level { iri: string; label: string; building?: string }
export interface Device { iri: string; label: string; functions: string[]; room: string | null }
export interface EntryRoom { iri?: string; label: string; level?: string; cls?: string; levelName?: string }
export interface Comment { at: string; by: string; text: string }
/** None: a device that is there; the space itself; or, on a design walk, a wish. An older walk may hold a "measure": a space's size only. */
export type Kind = "space" | "wish";
export const WANTS = ["add", "change", "move", "remove"] as const;
export type Want = (typeof WANTS)[number];
export const SIDES = ["length", "width", "height"] as const;
export type Measures = Partial<Record<(typeof SIDES)[number], number>>;
export interface Entry {
  kind?: Kind | "measure"; measures?: Measures; want?: Want;
  id: string; at: string; room: EntryRoom; functions: string[]; device: { iri?: string; label: string };
  notes?: string; barcode?: string; photos: string[]; videos?: string[]; comments?: Comment[];
}
export interface Walk { id: string; label: string; status: "open" | "submitted" | "taken" | "done"; entries: number; expiresAt: string; withdrawn: boolean; createdAt?: string; createdBy?: string; submittedAt?: string; takenAt?: string; option?: string; source?: string; stage?: string }
export interface Hello { link: Walk; smartHomeId: string | null; rooms: Room[]; levels: Level[]; devices: Device[]; functions: Fn[]; entries: Entry[] }

export const OTHER = "other:";
export const MAX_TEXT = 80;

/** The choices under a path ("" for the first level), in the vocabulary's order. */
export function childrenOf(fns: Fn[], path: string): Fn[] {
  const depth = path ? path.split("/").length : 0;
  return fns.filter((f) => f.level === depth + 1 && (depth === 0 ? !f.code.includes("/") : f.code.startsWith(`${path}/`)));
}

/** A level-3 concept is a device type: choosing it ends the path. */
export const isLeaf = (fns: Fn[], code: string) => !childrenOf(fns, code).length;

/** "Other" with the person's words, under the path so far (or at the top). */
export function otherCode(path: string, text: string): string {
  const words = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  if (!words) return "";
  return path ? `${path}/${OTHER}${words}` : `${OTHER}${words}`;
}

/** A function's name, in the page's language: "Sensors › Other: radon meter" for the person's own. */
export function fnLabel(fns: Fn[], code: string, lang: Lang, otherWord = "Other"): string {
  const at = code.indexOf(OTHER);
  if (at >= 0) {
    const path = code.slice(0, Math.max(0, at - 1));
    const words = code.slice(at + OTHER.length);
    return path ? `${fnLabel(fns, path, lang)} › ${otherWord}: ${words}` : `${otherWord}: ${words}`;
  }
  const f = fns.find((x) => x.code === code);
  return f ? f.label[lang] || f.label.en : code;
}

/** The trail of a path, for the breadcrumb: [{code, label}]. */
export function trail(fns: Fn[], path: string, lang: Lang): Array<{ code: string; label: string }> {
  if (!path) return [];
  const parts = path.split("/");
  return parts.map((_, i) => {
    const code = parts.slice(0, i + 1).join("/");
    return { code, label: fnLabel(fns, code, lang) };
  });
}

/** The symbol of a choice, or of the first device type under it. */
export function symbolOf(fns: Fn[], code: string): string | undefined {
  const f = fns.find((x) => x.code === code);
  if (f?.symbol) return f.symbol;
  return fns.find((x) => x.symbol && x.code.startsWith(`${code}/`))?.symbol;
}

/** Same room? An existing one by its IRI, a new one by its name and floor. */
export const roomKey = (r: EntryRoom) => (r.iri ? r.iri : `new:${r.label.trim().toLowerCase()}@${r.level ?? r.levelName ?? ""}`);

/** A room with its number, when the plan has one: "0.3 Salon". */
export function roomName(r: EntryRoom, rooms: Room[]): string {
  const code = r.iri && rooms.find((x) => x.iri === r.iri)?.code;
  return code ? `${code} ${r.label}` : r.label;
}
const running = (r: Room) => (r.code ? Number(r.code.slice(r.code.indexOf(".") + 1)) : Infinity);

/**
 * The rooms to pick from, floor by floor: the configuration's, then the new
 * rooms this walk has recorded already (so the second thing in a new garage
 * goes into the same garage).
 */
export function roomGroups(rooms: Room[], levels: Level[], entries: Entry[], noFloor: string): Array<{ key: string; label: string; rooms: EntryRoom[] }> {
  const groups = new Map<string, { key: string; label: string; rooms: EntryRoom[] }>();
  const group = (key: string, label: string) => {
    if (!groups.has(key)) groups.set(key, { key, label, rooms: [] });
    return groups.get(key)!;
  };
  for (const l of levels) group(l.iri, l.building ? `${l.label} · ${l.building}` : l.label);
  const byNumber = (a: Room, b: Room) => (running(a) === running(b) ? 0 : running(a) - running(b));
  for (const r of [...rooms].sort(byNumber)) group(r.level ?? "", r.level ? (r.levelLabel ?? "") : noFloor).rooms.push({ iri: r.iri, label: r.label, cls: r.cls, ...(r.level ? { level: r.level } : {}) });
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.room.iri) continue;
    const k = roomKey(e.room);
    if (seen.has(k)) continue;
    seen.add(k);
    const g = e.room.level ? group(e.room.level, levels.find((l) => l.iri === e.room.level)?.label ?? "") : group(`name:${e.room.levelName ?? ""}`, e.room.levelName || noFloor);
    g.rooms.push({ ...e.room });
  }
  return [...groups.values()].filter((g) => g.rooms.length);
}

/** The registered devices, those in the chosen room first. */
export function devicesFor(devices: Device[], room: EntryRoom): { here: Device[]; elsewhere: Device[] } {
  const here = room.iri ? devices.filter((d) => d.room === room.iri) : [];
  return { here, elsewhere: devices.filter((d) => !here.includes(d)) };
}

/** A sensible first name for a new device: its first function's name. */
export function suggestedName(fns: Fn[], functions: string[], lang: Lang): string {
  const first = functions[0];
  if (!first) return "";
  const at = first.indexOf(OTHER);
  return (at >= 0 ? first.slice(at + OTHER.length) : fnLabel(fns, first, lang)).slice(0, MAX_TEXT);
}

export interface Form {
  kind?: Kind; want?: Want; measures: Record<(typeof SIDES)[number], string>;
  id?: string; room: EntryRoom | null; functions: string[];
  device: { iri?: string; label: string }; notes: string; barcode: string; photos: string[]; videos: string[];
}
const noMeasures = { length: "", width: "", height: "" };
export const emptyForm = (room: EntryRoom | null = null, kind?: Kind): Form => ({ ...(kind ? { kind } : {}), measures: { ...noMeasures }, room, functions: [], device: { label: "" }, notes: "", barcode: "", photos: [], videos: [] });
export const formOf = (e: Entry): Form => ({
  ...(e.kind ? { kind: e.kind === "measure" ? "space" as const : e.kind } : {}), ...(e.want ? { want: e.want } : {}),
  measures: { length: String(e.measures?.length ?? ""), width: String(e.measures?.width ?? ""), height: String(e.measures?.height ?? "") },
  id: e.id, room: { ...e.room }, functions: [...e.functions], device: { ...e.device },
  notes: e.notes ?? "", barcode: e.barcode ?? "", photos: [...e.photos], videos: [...(e.videos ?? [])],
});

/** Metres as typed, with a comma or a point; null when it is no length of a room. */
export function metres(text: string): number | null {
  const s = text.trim().replace(",", ".").replace(/\s*m$/i, "");
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  return n >= 0.1 && n <= 100 ? n : null;
}

/** "4.25 × 3 m · height 2.5 m", with the sides that were measured. */
export function measuresText(m: Measures | undefined, t: (k: string) => string): string {
  if (!m) return "";
  const both = m.length && m.width;
  return [
    both ? `${m.length} × ${m.width} m` : m.length ? `${t("cap.m.length")} ${m.length} m` : m.width ? `${t("cap.m.width")} ${m.width} m` : "",
    m.height ? `${t("cap.m.height")} ${m.height} m` : "",
  ].filter(Boolean).join(" · ");
}

/** An entry in a line: its device, the space itself with its size, or its wish. */
export function titleOf(e: Entry, t: (k: string) => string): string {
  if (e.kind === "space" || e.kind === "measure") return [t("cap.space"), measuresText(e.measures, t)].filter(Boolean).join(" · ");
  if (e.kind === "wish") return [t(`cap.want.${e.want}`), e.device.label || e.notes?.slice(0, MAX_TEXT)].filter(Boolean).join(": ");
  return e.device.label;
}

/** What is still missing before the entry can be saved, or "" when it can. */
export function missing(f: Form): "room" | "function" | "device" | "space" | "wish" | "" {
  if (!f.room || !f.room.label.trim()) return "room";
  if (f.kind === "space") {
    const typed = SIDES.map((k) => f.measures[k]).filter((x) => x.trim());
    if (typed.some((x) => metres(x) === null)) return "space";
    return typed.length || f.photos.length || f.videos.length || f.notes.trim() ? "" : "space";
  }
  if (f.kind === "wish") return f.want && (f.notes.trim() || f.device.label.trim() || f.functions.length) ? "" : "wish";
  if (!f.functions.length) return "function";
  if (!f.device.label.trim()) return "device";
  return "";
}

/** The entry as the capture endpoint's saveEntry takes it. */
export function entryOf(f: Form) {
  const r = f.room!;
  return {
    ...(f.id ? { id: f.id } : {}),
    room: r.iri ? { iri: r.iri, label: r.label } : {
      label: r.label.trim(), ...(r.cls ? { cls: r.cls } : {}), ...(r.level ? { level: r.level } : r.levelName ? { levelName: r.levelName.trim() } : {}),
    },
    ...(f.kind ? { kind: f.kind } : {}),
    ...(f.kind === "wish" ? { want: f.want } : {}),
    ...(f.kind === "space" && SIDES.some((k) => f.measures[k].trim()) ? { measures: Object.fromEntries(SIDES.filter((k) => f.measures[k].trim()).map((k) => [k, metres(f.measures[k])])) } : {}),
    functions: f.functions,
    device: f.device.iri ? { iri: f.device.iri, label: f.device.label } : { label: f.device.label.trim() },
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
    ...(f.barcode.trim() ? { barcode: f.barcode.trim() } : {}),
    photos: f.photos, ...(f.videos.length ? { videos: f.videos } : {}),
  };
}

/** Kinds of a new room, as the T-Box has them. */
export const ROOM_KINDS: Array<{ cls: string; label: Words }> = [
  { cls: "rec:LivingRoom", label: { en: "Living room", de: "Wohnzimmer", fr: "Séjour" } },
  { cls: "dhc:Kitchen", label: { en: "Kitchen", de: "Küche", fr: "Cuisine" } },
  { cls: "rec:DiningRoom", label: { en: "Dining room", de: "Esszimmer", fr: "Salle à manger" } },
  { cls: "rec:Bedroom", label: { en: "Bedroom", de: "Schlafzimmer", fr: "Chambre" } },
  { cls: "rec:Bathroom", label: { en: "Bathroom", de: "Bad", fr: "Salle de bains" } },
  { cls: "rec:Toilet", label: { en: "Toilet", de: "WC", fr: "WC" } },
  { cls: "rec:Hallway", label: { en: "Hallway", de: "Flur", fr: "Couloir" } },
  { cls: "rec:Office", label: { en: "Office", de: "Arbeitszimmer", fr: "Bureau" } },
  { cls: "rec:Storage", label: { en: "Storage", de: "Abstellraum", fr: "Rangement" } },
  { cls: "rec:Garage", label: { en: "Garage", de: "Garage", fr: "Garage" } },
  { cls: "rec:Workshop", label: { en: "Workshop", de: "Werkstatt", fr: "Atelier" } },
  { cls: "rec:Room", label: { en: "Other room", de: "Anderer Raum", fr: "Autre pièce" } },
];

/** The walk's entries by room, in the order they were first recorded. */
export function byRoom(entries: Entry[]): Array<{ key: string; room: EntryRoom; entries: Entry[] }> {
  const out = new Map<string, { key: string; room: EntryRoom; entries: Entry[] }>();
  for (const e of entries) {
    const k = roomKey(e.room);
    if (!out.has(k)) out.set(k, { key: k, room: e.room, entries: [] });
    out.get(k)!.entries.push(e);
  }
  return [...out.values()];
}

/** The phone's link in the page's language: /de/c/?k=… for German. */
export function localised(url: string, lang: Lang): string {
  return lang === "en" ? url : url.replace(/\/c\/\?/, `/${lang}/c/?`);
}
