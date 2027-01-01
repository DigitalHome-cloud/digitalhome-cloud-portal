/**
 * The official cadastre on the page (darkfactory ADR 0035): what a search
 * answers, and where each building outline goes. Pure, tested without a browser.
 */
import { isOutbuilding, type Rules, type SpaceNode } from "./model.ts";

type Pt = [number, number];
export interface FoundParcel { ref: string; name: string; commune: string; m2: number; outlines: Pt[][]; here?: boolean; kept?: boolean }
export interface FoundBuilding { id: string; m2: number; outline: Pt[]; parcel?: string; light?: boolean }
export interface Found {
  place: { label: string; score: number }; radius: number; credit: string; cut: boolean; prefixes?: string[];
  parcels: FoundParcel[]; buildings: FoundBuilding[];
}
/** "" leaves an outline out; a building's IRI; or "new " and the type of a new building. */
export type Target = string;
export const NEW = "new ";

/** The countries whose cadastre core has built in. */
export const hasCadastre = (smartHomeId: string) => /^FR-/i.test(smartHomeId);

/** The outlines on the chosen parcels, the largest first. */
export const onParcels = (f: Found, chosen: string[]) => f.buildings.filter((b) => b.parcel && chosen.includes(b.parcel));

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
