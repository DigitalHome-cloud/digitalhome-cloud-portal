// Board labels from a configuration graph (darkfactory ADR 0024): the pro
// edge's labels.py cases, on an invented board. Run: yarn test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readDesign, layout, strips, numbers, cableLabels, cableOd, designsFor, pointLabels, warnings, cleanSettings, librarySymbol, defaultFor } from "../../src/labels/board.ts";

const TTL = `
@prefix dhc: <https://digitalhome.cloud/ontology#> .
@prefix dhp: <https://digitalhome.cloud/pro#> .
@prefix rec: <https://w3id.org/rec#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix : <https://example.org/w/> .

:b1 a dhc:DistributionBoard ; rdfs:label "Main board" ; dhp:labelShort "TD" ; dhp:rows 2 ; dhp:modulesPerRow 13 .
:r1 a dhc:RCD ; rdfs:label "RCD 1" ; dhp:onBoard :b1 ; dhp:row 1 ; dhp:slot 1 ; dhp:modules 2 ;
    dhc:ratedCurrent 40 ; dhc:sensitivityMA 30 ; dhc:rcdType "A" ; dhp:phaseConductor "L1" .
:q1 a dhc:ProtectionDevice ; dhp:onBoard :b1 ; dhp:row 1 ; dhp:slot 3 ; dhp:modules 1 .
:c1 a dhc:Circuit ; rdfs:label "Kitchen sockets" ; dhc:hasProtection :q1, :r1 ; dhc:ratedCurrent 20 ; dhc:crossSection 2.5 ;
    dhc:hasCircuitType dhc:CircuitType_Socket .
:q2 a dhc:ProtectionDevice ; dhp:onBoard :b1 ; dhp:row 1 ; dhp:slot 6 ; dhp:modules 2 .
:c2 a dhc:Circuit ; rdfs:label "Hob" ; dhc:hasProtection :q2, :r1 ; dhc:ratedCurrent 32 ; dhc:crossSection 6 ;
    dhc:phase 3 ; dhp:phaseConductor "L1L2L3" ; dhp:appliance "hob" ; dhp:toVerify true .
:q3 a dhc:ProtectionDevice ; dhp:onBoard :b1 ; dhp:modules 1 .
:c3 a dhc:Circuit ; rdfs:label "Lights" ; dhc:hasProtection :q3, :r1 ; dhc:hasCircuitType dhc:CircuitType_Lighting ;
    dhc:crossSection 1.5 .
:s1 a dhc:SurgeProtector ; rdfs:label "Surge" ; dhp:onBoard :b1 ; dhp:row 2 ; dhp:slot 12 ; dhp:modules 2 .
:m1 a dhc:ProtectionDevice ; rdfs:label "AGCP" ; dhp:protectionKind "main_breaker" ; dhp:onBoard :b1 ; dhp:modules 0 .
:k1 a rec:Room ; rdfs:label "Kitchen" .
:p1 a dhp:Point ; rdfs:label "Socket by the window" ; dhp:kind "socket" ; dhp:onCircuit :c1 ; rec:locatedIn :k1 .
`;
const CARDS = { site: "https://portal.example.org/", homeId: "h-example01" };

test("the graph reads as the pro edge's design: RCDs, their circuits, the phases, the devices", () => {
  const d = readDesign(TTL);
  assert.equal(d.supply, "3N~400V");                          // a phase is named: three-phase
  const [b] = d.boards;
  assert.equal(b.rcds.length, 1);
  assert.deepEqual(b.rcds[0].circuits.map((c) => [c.label, c.phase]), [["Hob", "L1L2L3"], ["Kitchen sockets", "L1"], ["Lights", "L1"]]);
  assert.deepEqual(b.devices.map((x) => x.kind), ["main_breaker", "surge_protector"]);
  assert.equal(readDesign(TTL, "1N~230V").supply, "1N~230V");
});

test("cells follow dhp:row and dhp:slot; gaps are free; an unread position takes the first gap", () => {
  const [b] = layout(readDesign(TTL));
  const row1 = b.rows[0].cells.map((c) => (c.free ? `free${c.width}` : `${c.title}@${numbers(c)}${c.placed ? "" : "?"}`));
  assert.deepEqual(row1, ["RCD 1@1–2", "Kitchen sockets@3", "Lights@4?", "free1", "Hob@6–7", "free6"]);
  assert.equal(b.rows[1].cells.find((c) => c.title === "Surge")!.first, 13 + 12);
  assert.ok(!b.rows.flatMap((r) => r.cells).some((c) => c.title === "AGCP"));  // upstream: no module on the board
});

test("a row wider than 200 mm is cut between cells, blanks module by module", () => {
  const d = readDesign(TTL);
  assert.deepEqual(strips(d, 17.5).map((s) => [s.row, s.part, s.width]), [[1, " (1)", 192.5], [1, " (2)", 35], [2, " (1)", 192.5], [2, " (2)", 35]]);
  assert.deepEqual(strips(d, 12).map((s) => s.part), ["", ""]);
});

test("board strips are designs the labels function takes: ≤ 200 mm, fills from the palette, rot 270 for narrow", () => {
  const ds = designsFor(readDesign(TTL), { kind: "board", module_mm: 12 }, CARDS);
  assert.equal(ds.length, 2);
  assert.equal(ds[0].w, 156);
  const els = ds[0].els;
  assert.ok(els.length <= 200);
  const fills = new Set(els.filter((e) => e.t === "rect" && e.fill).map((e) => (e as { fill: string }).fill));
  assert.deepEqual([...fills].sort(), ["#111111", "#7b4a21", "#8c8c8c"]);     // the hob's L1-L2-L3 bar, the RCD's L1
  assert.ok(els.some((e) => e.t === "text" && e.rot === 270 && e.text.startsWith("Kitchen")));
  for (const e of els) if (e.t === "symbol") assert.match(e.id, /^[a-z0-9]+(?:[-/:.][a-z0-9]+)*$/);
});

test("QR labels and tags open the item's card by homeId; none without a home", () => {
  const d = readDesign(TTL);
  const qr = designsFor(d, { kind: "qr" }, CARDS);
  assert.equal(qr.length, 5);
  assert.deepEqual([qr[0].w, qr[0].h], [70, 37]);
  assert.equal((qr[0].els[0] as { data: string }).data, "https://portal.example.org/id/?h=h-example01&i=r1");
  const tags = designsFor(d, { kind: "tag", tag_mm: 16 }, CARDS);
  assert.equal(tags[0].name, "Socket by the window");                          // the points first
  assert.equal(tags.length, 6);
  assert.deepEqual(designsFor(d, { kind: "qr" }, null), []);
  assert.equal(pointLabels(d)[0].number, "3");
});

test("cable labels: two per circuit, 2 × (π d + 2) long, d from the cores and section", () => {
  const d = readDesign(TTL);
  const s = cleanSettings({ kind: "cable" });
  const labs = cableLabels(d, s);
  assert.equal(labs.length, 6);
  const hob = labs.find((l) => l.title === "Hob")!;
  assert.equal(hob.cable, "5G6");
  assert.equal(hob.diameter, cableOd(5, 6));
  assert.equal(hob.length, Math.round(2 * (Math.PI * 15 + 2) * 10) / 10);
  assert.equal(cableOd(3, null), 9.5);
  assert.ok(designsFor(d, s, null).every((x) => x.w <= 200));
});

test("warnings: position not read, no rating, to verify, no phase", () => {
  const w = warnings(readDesign(TTL), cleanSettings({}));
  const by = (code: string) => w.filter((x) => x.code === code).map((x) => x.title);
  assert.deepEqual(by("position"), ["Lights"]);
  assert.deepEqual(by("no_rating"), ["Lights"]);
  assert.deepEqual(by("to_verify"), ["Hob"]);
  assert.throws(() => cleanSettings({ module_mm: 40 }), /module_mm/);
});

test("pro edge symbol ids map to the library", () => {
  assert.equal(librarySymbol(defaultFor("circuit", "cooking")), "friendly/hob");
  assert.equal(librarySymbol("nfc15100/socket-16a"), "nfc15100/socket-16a");
  assert.equal(librarySymbol("unknown"), "");
});
