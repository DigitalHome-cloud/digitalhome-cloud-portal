// Matching inventory units to configuration devices: by shared words, the room
// first, each used once; links as setRoomDevice ops. Every id is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkOp, proposals, roomOfUnit, state, words, type MDevice, type MUnit } from "../../src/inventory/match.ts";
import { mark } from "../../src/spaces/plan.ts";

const room = (id: string) => ({ kind: "box", id, name: id, boxKind: "room" });
const roomIri = new Map([["b-living", "urn:r:living"], ["b-office", "urn:r:office"]]);
const units: MUnit[] = [
  { id: "u-1", articleName: "devolo dLAN 1200+ WiFi ac", serial: "S1", path: [room("b-living")] },
  { id: "u-2", articleName: "devolo dLAN 1200+", path: [{ kind: "box", id: "b-shelf", name: "Shelf" }, room("b-office")] },
  { id: "u-3", articleName: "HomeMatic CCU3", path: [room("b-office")] },
  { id: "u-4", articleName: "Coffee machine" },
];
const devices: MDevice[] = [
  { iri: "urn:d:a", id: "a", label: "devolo 2.4 Office", room: { iri: "urn:r:office", label: "Office" } },
  { iri: "urn:d:b", id: "b", label: "devolo 1.4 Living", room: { iri: "urn:r:living", label: "Living" } },
  { iri: "urn:d:c", id: "c", label: "CCU3", room: { iri: "urn:r:office", label: "Office" } },
  { iri: "urn:d:d", id: "d", label: "Router", room: { iri: "urn:r:office", label: "Office" } },
];

test("words keep names with digits and drop short noise", () => {
  assert.deepEqual(words("HomeMatic CCU3, 2.4 GHz"), ["homematic", "ccu3", "ghz"]);
});

test("a unit's room is the room place on its path", () => {
  assert.equal(roomOfUnit(units[1], roomIri), "urn:r:office");
  assert.equal(roomOfUnit(units[3], roomIri), undefined);
});

test("two of one article go to the devices in their own rooms; a unit with no shared word is left", () => {
  const p = proposals(units, devices, roomIri);
  assert.deepEqual(p.map((x) => [x.unit.id, x.device.id, x.sameRoom]), [["u-1", "b", true], ["u-2", "a", true], ["u-3", "c", true]]);
  assert.deepEqual(p[2].words, ["ccu3"]);
});

test("a linked unit and a linked device are proposed no more", () => {
  const linked = devices.map((d) => (d.id === "c" ? { ...d, unit: { id: "u-3" } } : d));
  assert.deepEqual(proposals(units, linked, roomIri).map((x) => x.unit.id), ["u-1", "u-2"]);
  const s = state(units, linked);
  assert.deepEqual(s.linked.map((l) => [l.device.id, l.unit?.id]), [["c", "u-3"]]);
  assert.deepEqual(s.loose.map((u) => u.id), ["u-1", "u-2", "u-4"]);
  assert.deepEqual(s.free.map((d) => d.id), ["a", "b", "d"]);
});

test("a link is setRoomDevice with the unit's id and serial; null unlinks", () => {
  assert.deepEqual(linkOp("urn:d:b", units[0]), { op: "setRoomDevice", device: "urn:d:b", unit: { id: "u-1", serial: "S1" } });
  assert.deepEqual(linkOp("urn:d:b", null), { op: "setRoomDevice", device: "urn:d:b", unit: null });
});

test("a network cabinet has its own mark on the plan", () => {
  assert.equal(mark(["brick:ICT_Rack"]), "▤");
});
