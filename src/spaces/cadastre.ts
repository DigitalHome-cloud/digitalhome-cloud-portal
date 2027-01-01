/**
 * The official cadastre on the page (darkfactory ADR 0035): what a search
 * answers, and where each building outline goes. Pure, tested without a browser.
 */
import { isOutbuilding, type Rules, type SpaceNode } from "./model.ts";

type Pt = [number, number];
export interface FoundParcel { ref: string; name: string; commune: string; m2: number; outlines: Pt[][]; here?: boolean; kept?: boolean }
export interface FoundBuilding { id: string; m2: number; outline: Pt[]; parcel?: string; light?: boolean }
export interface Found {
  place: { label: string; score: number; lon: number; lat: number }; radius: number; credit: string; cut: boolean; prefixes?: string[];
  parcels: FoundParcel[]; buildings: FoundBuilding[];
}
/** "" leaves an outline out; a building's IRI; or "new " and the type of a new building. */
export type Target = string;
export const NEW = "new ";

/** The countries whose cadastre core has built in. */
export const hasCadastre = (smartHomeId: string) => /^FR-/i.test(smartHomeId);

/** The map shows this much of what was read, so a small move still has parcels at its edge. */
export const SHOWN = 1.4;
/** Degrees per metre at a latitude: core's own frame, so the photo lies under the outlines. */
const M_PER_DEG = 111_319.49;
const perX = (lat: number) => 1 / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
type Place = { lon: number; lat: number };
/** The point x, y metres from the middle of the map (y down), as lon and lat. */
export const pointAt = (c: Place, [x, y]: Pt): Pt => [c.lon + x * perX(c.lat), c.lat - y / M_PER_DEG];
/** Where a place is on a map around c, in metres. */
export const onMap = (c: Place, p: Place): Pt => [(p.lon - c.lon) / perX(c.lat), (c.lat - p.lat) * M_PER_DEG];
/** IGN's aerial photo of the square around c (open data, no key). */
export function photoOf(c: Place, radius: number, size = 1200): string {
  const [w, n] = pointAt(c, [-radius, -radius]), [e, s] = pointAt(c, [radius, radius]);
  return `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({ SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetMap", LAYERS: "ORTHOIMAGERY.ORTHOPHOTOS", STYLES: "", CRS: "CRS:84",
    BBOX: [w, s, e, n].map((v) => v.toFixed(7)).join(","), WIDTH: String(size), HEIGHT: String(size), FORMAT: "image/jpeg" })}`;
}
/** What was read before and what is read now: a parcel chosen before the map moved stays known. */
export function remember<T extends Pick<Found, "parcels" | "buildings">>(old: Pick<Found, "parcels" | "buildings"> | null, now: T): Pick<Found, "parcels" | "buildings"> {
  const p = new Map([...(old?.parcels ?? []), ...now.parcels].map((x) => [x.ref, x])), b = new Map([...(old?.buildings ?? []), ...now.buildings].map((x) => [x.id, x]));
  return { parcels: [...p.values()], buildings: [...b.values()].sort((x, y) => y.m2 - x.m2) };
}

/** The outlines on the chosen parcels, the largest first. */
export const onParcels = (f: Pick<Found, "buildings">, chosen: string[]) => f.buildings.filter((b) => b.parcel && chosen.includes(b.parcel));

/** Where the outlines go: the person's own choices, else the largest solid one to the home's first house not drawn yet. */
export function targetsFor(list: FoundBuilding[], buildings: SpaceNode[], rules: Rules | null, own: Record<string, Target>): Record<string, Target> {
  const out: Record<string, Target> = Object.fromEntries(list.map((b) => [b.id, own[b.id] ?? ""]));
  const house = buildings.find((b) => !b.plan && !isOutbuilding(rules, b.cls));
  const main = list.find((b) => !b.light);
  if (house && main && own[main.id] === undefined && !Object.values(out).includes(house.iri)) out[main.id] = house.iri;
  return out;
}

/** What importHomeCadastre takes. */
export const pickOf = (chosen: string[], targets: Record<string, Target>, nameOfType: (cls: string) => string) => ({
  parcels: chosen,
  buildings: Object.entries(targets).filter(([, to]) => to).map(([id, to]) => (to.startsWith(NEW)
    ? { id, cls: to.slice(NEW.length), label: nameOfType(to.slice(NEW.length)) } : { id, building: to })),
});
