/**
 * Matching the units of a home's inventory to the devices of its configuration
 * (darkfactory ADR 0032, phase 4). A device records the unit it is as REC's
 * rec:assetTag (the unit's id) and rec:serialNumber; this proposes the pairs
 * for a person to confirm: the same room, and words the unit's name or article
 * shares with the device's name or notes. Nothing is linked unconfirmed.
 */

export interface MUnit { id: string; name?: string; articleName?: string; serial?: string; path?: Array<{ kind: string; id: string; name: string; boxKind?: string }> }
export interface MDevice { iri: string; id: string; label: string; notes?: string; room?: { iri: string; label: string }; unit?: { id: string; serial?: string } }
export interface Proposal { unit: MUnit; device: MDevice; sameRoom: boolean; words: string[]; score: number }
export type Op = { op: string; [k: string]: unknown };

/** The words worth comparing: lower case, letters and digits, three or more characters, or a letter run with a digit (ccu3). */
export function words(s: string): string[] {
  return [...new Set(s.toLowerCase().split(/[^a-z0-9äöüßéèàçâêîôû]+/).filter((w) => w.length >= 3 || /\d/.test(w) && /[a-z]/.test(w)))];
}

/** The twin room a unit stands in: the room place on its path, by the room places' twin IRIs. */
export function roomOfUnit(u: MUnit, roomIri: Map<string, string>): string | undefined {
  for (const s of u.path ?? []) if (s.kind === "box" && roomIri.has(s.id)) return roomIri.get(s.id);
  return undefined;
}

export const unitName = (u: MUnit) => u.name || u.articleName || u.id;

/**
 * The pairs to propose: units no device has yet and devices with no unit, each
 * used once, the best first. A pair needs a shared word; the same room counts
 * for more, so two of the same article go to the devices in their own rooms.
 */
export function proposals(units: MUnit[], devices: MDevice[], roomIri: Map<string, string>): Proposal[] {
  const taken = new Set(devices.map((d) => d.unit?.id).filter(Boolean) as string[]);
  const free = { units: units.filter((u) => !taken.has(u.id)), devices: devices.filter((d) => !d.unit) };
  const all: Proposal[] = [];
  for (const u of free.units) {
    const uw = words(`${u.name ?? ""} ${u.articleName ?? ""}`);
    const room = roomOfUnit(u, roomIri);
    for (const d of free.devices) {
      const dw = new Set(words(`${d.label} ${d.notes ?? ""}`));
      const shared = uw.filter((w) => dw.has(w));
      if (!shared.length) continue;
      const sameRoom = !!room && room === d.room?.iri;
      all.push({ unit: u, device: d, sameRoom, words: shared, score: shared.length + (sameRoom ? 3 : 0) });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const usedU = new Set<string>(), usedD = new Set<string>(), out: Proposal[] = [];
  for (const p of all) {
    if (usedU.has(p.unit.id) || usedD.has(p.device.iri)) continue;
    usedU.add(p.unit.id); usedD.add(p.device.iri); out.push(p);
  }
  return out;
}

/** The op that links a unit to a device (or unlinks it, unit null). */
export const linkOp = (device: string, u: MUnit | null): Op =>
  ({ op: "setRoomDevice", device, unit: u ? { id: u.id, ...(u.serial ? { serial: u.serial } : {}) } : null });

/** Units no device has, and the linked pairs (a link to a unit no longer in the home is shown as gone). */
export function state(units: MUnit[], devices: MDevice[]) {
  const byId = new Map(units.map((u) => [u.id, u]));
  const linked = devices.filter((d) => d.unit).map((d) => ({ device: d, unit: byId.get(d.unit!.id) }));
  const has = new Set(linked.map((l) => l.device.unit!.id));
  return { linked, loose: units.filter((u) => !has.has(u.id)), free: devices.filter((d) => !d.unit) };
}
