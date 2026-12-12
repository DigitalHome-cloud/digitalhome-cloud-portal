// The circuit designer's pure parts: the columns, the loose devices, what fits
// where, and the op each drop becomes. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { columns, dropOps, fit, heldFunctions, loose, palette, refusal, wantedType, type Loaded } from "../../src/circuits/model.ts";

const w = (en: string) => ({ en, de: `${en} (de)`, fr: `${en} (fr)` });
const FNS = [
  { code: "sockets", level: 1, label: w("Sockets") },
  { code: "sockets/passive", level: 2, label: w("Plain") },
  { code: "sockets/passive/socket", level: 3, label: w("Socket"), endpoint: "socket", circuits: ["socket"] },
  { code: "actuators", level: 1, label: w("Actuators") },
  { code: "actuators/passive", level: 2, label: w("Plain") },
  { code: "actuators/passive/light", level: 3, label: w("Light"), endpoint: "light", circuits: ["lighting"] },
  { code: "appliances", level: 1, label: w("Appliances") },
  { code: "appliances/passive", level: 2, label: w("Plain") },
  { code: "appliances/passive/fridge", level: 3, label: w("Fridge") },
];
const board = (id: string, o = {}) => ({ iri: `x/${id}`, id, kind: "board" as const, label: id, rows: 1, modulesPerRow: 12, capacity: 12, used: 0, fields: [], items: [] as any[], ...o });
const circuit = (id: string, type: string, o = {}) => ({ iri: `x/${id}`, id, label: id, type, phase: 1, dedicated: false, board: "main", endpoints: [] as any[], ...o });

const main = board("main", { items: [{ id: "r1" }, { id: "r2" }] });
const sub = board("garage", { fedBy: { circuit: "feed" }, items: [{ id: "r3" }] });
const D: Loaded = {
  id: "h-x-p01", kind: "option", version: "3",
  boards: [sub, main],
  circuits: [
    circuit("c1", "lighting", { rcd: "r1", endpoints: [{ iri: "x/p1", id: "p1", label: "Ceiling", functions: ["actuators/passive/light"] }] }),
    circuit("c2", "socket", { rcd: "r1" }),
    circuit("feed", "sub_board_feed", { feeds: "garage" }),
    circuit("c3", "socket", { rcd: "r3", board: "garage" }),
  ],
  rcds: [{ iri: "x/r1", id: "r1", kind: "rcd", label: "RCD 1", modules: 2, circuits: ["c1", "c2"] }, { iri: "x/r2", id: "r2", kind: "rcd", label: "RCD 2", modules: 2, circuits: [] }, { iri: "x/r3", id: "r3", kind: "rcd", label: "RCD 3", modules: 2, circuits: ["c3"] }] as any,
  findings: [],
  devices: [
    { iri: "x/p1", id: "p1", label: "Ceiling", types: [], functions: ["actuators/passive/light"], room: { iri: "x/kitchen", label: "Kitchen" } },
    { iri: "x/d1", id: "d1", label: "Fridge", types: [], functions: ["appliances/passive/fridge"], room: { iri: "x/kitchen", label: "Kitchen" } },
    { iri: "x/d2", id: "d2", label: "Socket by the door", types: [], functions: ["sockets/passive/socket"], room: { iri: "x/hall", label: "Hall" } },
    { iri: "x/d3", id: "d3", label: "Doorbell", types: [], functions: [] },
  ],
  types: { circuitTypes: [], functions: FNS as any, rcdMaxCircuits: 2 },
};

test("columns: the main board, then the sub-board its feed feeds; circuits under their RCD", () => {
  const cols = columns(D);
  assert.deepEqual(cols.map((c) => [c.board.id, c.depth]), [["main", 0], ["garage", 1]]);
  assert.deepEqual(cols[0].rcds.map((r) => [r.rcd.id, r.circuits.map((c) => c.id)]), [["r1", ["c1", "c2"]], ["r2", []]]);
  assert.deepEqual(cols[0].direct.map((c) => c.id), ["feed"]);
  assert.deepEqual(cols[1].rcds[0].circuits.map((c) => c.id), ["c3"]);
});

test("loose devices by room, those on a circuit left out", () => {
  assert.deepEqual(loose(D.devices!, D.circuits, "No room").map((g) => [g.label, g.devices.map((d) => d.label)]),
    [["Hall", ["Socket by the door"]], ["Kitchen", ["Fridge"]], ["No room", ["Doorbell"]]]);
  assert.deepEqual(palette(FNS as any).map((g) => [g.group.code, g.parts.map((p) => p.code)]),
    [["sockets", ["sockets/passive/socket"]], ["actuators", ["actuators/passive/light"]]]);
});

test("what fits: a light on lighting, a socket not, a fridge anywhere", () => {
  assert.equal(fit(FNS as any, ["actuators/passive/light"], "lighting"), "fit");
  assert.equal(fit(FNS as any, ["actuators/passive/light"], "socket"), "misfit");
  assert.equal(fit(FNS as any, ["appliances/passive/fridge"], "socket"), "any");
  assert.equal(fit(FNS as any, ["other:boiler"], "socket"), "any");
  assert.equal(wantedType(FNS as any, ["appliances/passive/fridge", "sockets/passive/socket"]), "socket");
  assert.deepEqual(heldFunctions({ kind: "endpoint", iri: "x/p1", circuit: "c1" }, D), ["actuators/passive/light"]);
});

test("drops become board ops; feeds, full RCDs and no-ops are refused", () => {
  assert.deepEqual(dropOps({ kind: "device", iri: "x/d1" }, { kind: "circuit", id: "c2" }, D, { lang: "en" }), [{ op: "addEndpoint", circuit: "c2", device: "x/d1" }]);
  assert.deepEqual(dropOps({ kind: "endpoint", iri: "x/p1", circuit: "c1" }, { kind: "circuit", id: "c2" }, D, { lang: "en" }), [{ op: "moveEndpoint", item: "x/p1", circuit: "c2" }]);
  assert.deepEqual(dropOps({ kind: "endpoint", iri: "x/p1", circuit: "c1" }, { kind: "loose" }, D, { lang: "en" }), [{ op: "removeEndpoint", item: "x/p1" }]);
  assert.deepEqual(dropOps({ kind: "part", code: "sockets/passive/socket" }, { kind: "circuit", id: "c2" }, D, { lang: "de", room: "x/hall" }),
    [{ op: "addEndpoint", circuit: "c2", kind: "socket", function: "sockets/passive/socket", label: "Socket (de)", room: "x/hall" }]);
  assert.deepEqual(dropOps({ kind: "circuit", id: "c2", rcd: "r1" }, { kind: "rcd", id: "r2" }, D, { lang: "en" }), [{ op: "moveCircuit", circuit: "c2", rcd: "r2" }, { op: "layout" }]);
  assert.equal(refusal({ kind: "circuit", id: "c3", rcd: "r3" }, { kind: "rcd", id: "r1" }, D), "rcdFull");
  assert.equal(refusal({ kind: "device", iri: "x/d1" }, { kind: "circuit", id: "feed" }, D), "feed");
  assert.equal(refusal({ kind: "endpoint", iri: "x/p1", circuit: "c1" }, { kind: "circuit", id: "c1" }, D), "same");
  assert.equal(refusal({ kind: "device", iri: "x/d1" }, { kind: "rcd", id: "r2" }, D), "endOnCircuit");
  assert.deepEqual(dropOps({ kind: "device", iri: "x/d1" }, { kind: "circuit", id: "feed" }, D, { lang: "en" }), []);
});
