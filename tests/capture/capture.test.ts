// The phone walk's pure parts (darkfactory ADR 0029): the function menu, the
// rooms with the walk's new ones, an entry as the endpoint takes it. Every
// name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formOf, measuresText, metres, titleOf, byRoom, childrenOf, devicesFor, emptyForm, entryOf, fnLabel, isLeaf, localised, missing, otherCode, roomGroups, roomName, suggestedName, symbolOf, trail,
  type Entry, type Fn,
} from "../../src/capture/model.ts";

const w = (en: string) => ({ en, de: `${en} (de)`, fr: `${en} (fr)` });
const FNS: Fn[] = [
  { code: "sockets", level: 1, label: w("Sockets") },
  { code: "sockets/passive", level: 2, label: w("Plain") },
  { code: "sockets/passive/socket", level: 3, label: w("Socket"), symbol: "nfc15100/socket" },
  { code: "sockets/passive/outdoor", level: 3, label: w("Outdoor socket") },
  { code: "sensors", level: 1, label: w("Sensors") },
  { code: "sensors/passive", level: 2, label: w("Stand-alone") },
  { code: "sensors/passive/smoke", level: 3, label: w("Smoke detector") },
];
const L = "x/level/eg", K = "x/room/kitchen";
const entry = (id: string, room: Entry["room"], functions = ["sockets/passive/socket"]): Entry =>
  ({ id, at: "", room, functions, device: { label: id }, photos: [] });

test("the function menu: three levels, the device types at the end", () => {
  assert.deepEqual(childrenOf(FNS, "").map((f) => f.code), ["sockets", "sensors"]);
  assert.deepEqual(childrenOf(FNS, "sockets").map((f) => f.code), ["sockets/passive"]);
  assert.deepEqual(childrenOf(FNS, "sockets/passive").map((f) => f.code), ["sockets/passive/socket", "sockets/passive/outdoor"]);
  assert.equal(isLeaf(FNS, "sockets/passive/socket"), true);
  assert.equal(isLeaf(FNS, "sockets"), false);
  assert.deepEqual(trail(FNS, "sockets/passive", "de").map((x) => x.label), ["Sockets (de)", "Plain (de)"]);
  assert.equal(symbolOf(FNS, "sockets"), "nfc15100/socket");
});

test("other, on every level, with the person's words", () => {
  assert.equal(otherCode("", "  wine   cooler "), "other:wine cooler");
  assert.equal(otherCode("sensors", "radon meter"), "sensors/other:radon meter");
  assert.equal(otherCode("sensors", "   "), "");
  assert.equal(otherCode("", "x".repeat(200)).length, "other:".length + 80);
  assert.equal(fnLabel(FNS, "sensors/other:radon meter", "en", "Other"), "Sensors › Other: radon meter");
  assert.equal(fnLabel(FNS, "other:wine cooler", "fr", "Autre"), "Autre: wine cooler");
  assert.equal(suggestedName(FNS, ["sensors/other:radon meter"], "en"), "radon meter");
  assert.equal(suggestedName(FNS, ["sockets/passive/socket"], "de"), "Socket (de)");
});

test("rooms floor by floor, and a new room is offered again once recorded", () => {
  const rooms = [{ iri: K, label: "Kitchen", cls: "dhc:Kitchen", level: L, levelLabel: "Ground floor" }];
  const levels = [{ iri: L, label: "Ground floor" }, { iri: "x/level/og", label: "First floor" }];
  const entries = [
    entry("e1", { iri: K, label: "Kitchen" }),
    entry("e2", { label: "Garage", level: L, cls: "rec:Garage" }),
    entry("e3", { label: "garage ", level: L }),
    entry("e4", { label: "Cellar", levelName: "Basement" }),
  ];
  const g = roomGroups(rooms, levels, entries, "No floor");
  assert.deepEqual(g.map((x) => [x.label, x.rooms.map((r) => r.label)]), [["Ground floor", ["Kitchen", "Garage"]], ["Basement", ["Cellar"]]]);
  assert.deepEqual(byRoom(entries).map((x) => [x.room.label, x.entries.length]), [["Kitchen", 1], ["Garage", 2], ["Cellar", 1]]);
  const d = devicesFor([{ iri: "d1", label: "Hob", functions: [], room: K }, { iri: "d2", label: "Router", functions: [], room: null }], { iri: K, label: "Kitchen" });
  assert.deepEqual([d.here.map((x) => x.label), d.elsewhere.map((x) => x.label)], [["Hob"], ["Router"]]);
});

test("an entry as the endpoint takes it", () => {
  const f = emptyForm();
  assert.equal(missing(f), "room");
  f.room = { label: "Garage", level: L, cls: "rec:Garage" };
  assert.equal(missing(f), "function");
  f.functions = ["sockets/passive/socket", "other:charger"];
  assert.equal(missing(f), "device");
  f.device = { label: " Wall box " };
  f.notes = "  ";
  f.barcode = "4012345678901";
  assert.equal(missing(f), "");
  assert.deepEqual(entryOf(f), {
    room: { label: "Garage", cls: "rec:Garage", level: L }, functions: ["sockets/passive/socket", "other:charger"],
    device: { label: "Wall box" }, barcode: "4012345678901", photos: [],
  });
  assert.deepEqual(entryOf({ ...f, id: "e-1", room: { iri: K, label: "Kitchen", level: L }, device: { iri: "d1", label: "Hob" } }).room, { iri: K, label: "Kitchen" });
  assert.equal(localised("https://p.example.org/c/?k=abc", "de"), "https://p.example.org/de/c/?k=abc");
  assert.equal(localised("https://p.example.org/c/?k=abc", "en"), "https://p.example.org/c/?k=abc");
});

test("measurements, typed with a comma or a point", () => {
  assert.deepEqual(["4,25", " 3.1 m", "2", "0", "365", "4,2,5", "wide", ""].map(metres), [4.25, 3.1, 2, null, null, null, null, null]);
  const f = { ...emptyForm({ iri: K, label: "Kitchen" }, "space"), measures: { length: "4,25", width: "", height: "2,5" } };
  assert.equal(missing(f), "");
  assert.deepEqual(entryOf(f), { kind: "space", room: { iri: K, label: "Kitchen" }, measures: { length: 4.25, height: 2.5 }, functions: [], device: { label: "" }, photos: [] });
  assert.equal(missing({ ...f, measures: { length: "4,25", width: "x", height: "" } }), "space");
  assert.equal(missing(emptyForm({ label: "Attic" }, "space")), "space");
  const words = (k: string) => k.split(".").pop()!;
  assert.equal(measuresText({ length: 4.25, width: 3, height: 2.5 }, words), "4.25 × 3 m · height 2.5 m");
  const e = { ...entry("e9", { label: "Attic" }, []), kind: "measure" as const, measures: { width: 3 } };
  assert.deepEqual(formOf(e).measures, { length: "", width: "3", height: "" });
  assert.equal(titleOf(e, words), "space · width 3 m");
  // an older walk's size goes on as the space itself
  assert.equal(formOf(e).kind, "space");
});

test("the space itself: a picture, a video or a note is enough", () => {
  const f = emptyForm({ iri: K, label: "Kitchen" }, "space");
  assert.equal(missing({ ...f, notes: "Damp" }), "");
  assert.equal(missing({ ...f, photos: ["a"] }), "");
  assert.equal(missing({ ...f, videos: ["b"] }), "");
  assert.equal(missing({ ...f, videos: ["b"], measures: { length: "x", width: "", height: "" } }), "space");
  assert.deepEqual(entryOf({ ...f, videos: ["b"] }), { kind: "space", room: { iri: K, label: "Kitchen" }, functions: [], device: { label: "" }, photos: [], videos: ["b"] });
});

test("rooms by their number, and named with it", () => {
  const rooms = [["0.10", "Hall"], ["0.2", "Salon"], [undefined, "Loose"]].map(([code, label], i) => ({ iri: `r${i}`, label: label!, cls: "rec:Room", level: L, levelLabel: "Ground floor", ...(code ? { code } : {}) }));
  const g = roomGroups(rooms, [{ iri: L, label: "Ground floor" }], [], "-");
  assert.deepEqual(g[0].rooms.map((r) => roomName(r, rooms)), ["0.2 Salon", "0.10 Hall", "Loose"]);
});

test("a wish: what to do, and something said about it", () => {
  const f = emptyForm({ iri: K, label: "Kitchen" }, "wish");
  assert.equal(missing(f), "wish");
  assert.equal(missing({ ...f, notes: "An island" }), "wish");
  assert.equal(missing({ ...f, want: "add" }), "wish");
  assert.equal(missing({ ...f, want: "add", notes: "An island" }), "");
  assert.deepEqual(entryOf({ ...f, want: "remove", device: { iri: "d1", label: "Hob" } }), { kind: "wish", want: "remove", room: { iri: K, label: "Kitchen" }, functions: [], device: { iri: "d1", label: "Hob" }, photos: [] });
  const words = (k: string) => k.split(".").pop()!;
  assert.equal(titleOf({ ...entry("x", { label: "K" }, []), kind: "wish", want: "add", device: { label: "" }, notes: "An island" }, words), "add: An island");
});
