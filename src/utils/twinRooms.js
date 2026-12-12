// The rooms and areas of a home's twin, for the inventory's places
// (darkfactory ADR 0021, amended 2026-12-08): every subject of the live
// configuration that is a REC space (a room, a zone, an outdoor space, a
// technical space…), with its label and the level or building it is part of.
// Pure: quads in, [{ iri, label, within }] out.

const REC = "https://w3id.org/rec#";
const DHC = "https://digitalhome.cloud/ontology#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const PART = [`${REC}isPartOf`];

const SPACES = new Set([
  `${REC}Room`, `${REC}Space`, `${REC}Zone`, `${REC}OutdoorSpace`, `${REC}HVACZone`,
  `${DHC}OutdoorArea`, `${DHC}Garden`, `${DHC}ElectricalTechnicalSpace`,
]);
// REC's rooms of a home, by their own class (the twin may say rec:Kitchen, not rec:Room)
for (const c of ["Kitchen", "Bathroom", "Bedroom", "LivingRoom", "DiningRoom", "Office", "Hallway", "Corridor", "Toilet",
  "Laundry", "Storage", "StorageRoom", "Garage", "Basement", "Attic", "Stairwell", "UtilityRoom", "Workshop",
  "Balcony", "Terrace", "Entrance", "Lobby", "WasteRoom", "ShaftSpace"]) SPACES.add(`${REC}${c}`);
const LEVELS = new Set([`${REC}Building`, `${REC}Level`, `${REC}Site`]);
const local = (iri) => String(iri).replace(/[#/]$/, "").split(/[#/]/).pop();
const isSpace = (t) => !LEVELS.has(t) && (SPACES.has(t) || (t.startsWith(REC) && /(Room|Space|Zone)$/.test(t)));

export function twinRooms(quads) {
  const types = new Map(), labels = new Map(), part = new Map();
  for (const q of quads) {
    const s = q.subject.value, p = q.predicate.value, o = q.object.value;
    if (p === RDF_TYPE) (types.get(s) || types.set(s, []).get(s)).push(o);
    else if (p === LABEL && !labels.has(s)) labels.set(s, o);
    else if (PART.includes(p) && !part.has(s)) part.set(s, o);
  }
  const out = [];
  // what a level or a building is made of (rec:isPartOf) is a space of it, whatever its class
  const madeOf = (s) => { const up = part.get(s); return up && (types.get(up) || []).some((t) => LEVELS.has(t)); };
  for (const [s, ts] of types) {
    if (ts.some((t) => LEVELS.has(t)) || !(ts.some(isSpace) || madeOf(s))) continue;
    const up = part.get(s);
    out.push({ iri: s, label: labels.get(s) || local(s), within: up ? labels.get(up) || local(up) : "" });
  }
  return out.sort((a, b) => a.within.localeCompare(b.within) || a.label.localeCompare(b.label));
}

/** The live configuration's rooms, read as the ID card reads its graph. */
export async function liveRooms(homeId, { configurations, graphText }) {
  const conf = await configurations(homeId);
  if (!conf?.live) return { live: "", rooms: [] };
  const { Parser } = await import("n3");
  return { live: conf.live, rooms: twinRooms(new Parser().parse(await graphText(homeId, conf.live))) };
}
