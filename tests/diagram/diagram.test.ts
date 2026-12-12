// The single-line diagram's pure parts: sheets per board, the frames, the DXF
// and the path flattening. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { endpointSymbol, sheets } from "../../src/diagram/sheet.ts";
import { filled, pickFrame, placement, scaleText, seedFrame, type Captions } from "../../src/diagram/frame.ts";
import { flatten, toDxf } from "../../src/diagram/dxf.ts";
import { flattenPath } from "../../src/diagram/path.ts";

const CAP: Captions = { project: "Project", smartHome: "SmartHome", date: "Date", scale: "Scale", author: "Author", checked: "Checked", revision: "Rev.", page: "Sheet", format: "Size" };
const WORDS = { supply: "Supply", from: "From", sheet: "Sheet", points: "points", circuit: "F" };
const board = (id: string, o = {}) => ({ iri: `x/${id}`, id, kind: "board" as const, label: `Board ${id}`, rows: 1, modulesPerRow: 12, capacity: 12, used: 0, fields: [], items: [] as any[], ...o });
const circuit = (id: string, type: string, o = {}) => ({ iri: `x/${id}`, id, label: `Circuit ${id}`, type, phase: 1, dedicated: false, board: "main", endpoints: [] as any[], ...o });

const FNS = [{ code: "actuators/passive/light", level: 3, label: { en: "Light", de: "Licht", fr: "Lumière" }, symbol: "friendly/light-ceiling" }];
const D = {
  boards: [
    board("garage", { fedBy: { circuit: "feed", from: "main" }, items: [{ id: "r2", kind: "rcd" }] }),
    board("main", { items: [{ id: "q0", kind: "main_breaker", rating: 45, poles: 2 }, { id: "r1", kind: "rcd" }, { id: "b1", kind: "breaker", circuit: "c1", curve: "B", rating: 16 }] }),
  ],
  circuits: [
    circuit("c1", "lighting", { rcd: "r1", rating: 16, section: 1.5, endpoints: [{ iri: "x/p1", id: "p1", label: "Ceiling", functions: ["actuators/passive/light"], room: { iri: "x/k", label: "Kitchen" } }] }),
    circuit("c2", "socket", { rcd: "r1", rating: 20, section: 2.5, points: 6 }),
    circuit("feed", "sub_board_feed", { feeds: "garage", rating: 32, section: 6 }),
    circuit("g1", "socket", { rcd: "r2", board: "garage", rating: 16, section: 2.5 }),
  ],
  rcds: [{ iri: "x/r1", id: "r1", kind: "rcd", label: "RCD 1", modules: 2, sensitivity: 30, rcdType: "A", rating: 40, circuits: ["c1", "c2"] },
    { iri: "x/r2", id: "r2", kind: "rcd", label: "RCD 2", modules: 2, sensitivity: 30, rcdType: "AC", rating: 40, circuits: ["g1"] }] as any,
  functions: FNS as any,
};

test("one sheet per board: the main board first, the sub-board after it, each pointing to the other", () => {
  const ss = sheets(D as any, WORDS);
  assert.deepEqual(ss.map((s) => [s.board.id, s.page]), [["main", 1], ["garage", 2]]);
  const texts = (i: number) => ss[i].prims.filter((p) => p.t === "text").map((p: any) => p.v);
  assert.ok(texts(0).includes("45 A 2P"), "the main breaker");
  assert.ok(texts(0).includes("16 A B"), "a breaker's rating and curve");
  assert.ok(texts(0).includes("1,5 mm²"));
  assert.ok(texts(0).includes("→ Board garage") && texts(0).includes("Sheet 2"), "the feed points to the sub-board's sheet");
  assert.ok(texts(0).includes("6 × points"), "a circuit without end points shows its count");
  assert.ok(texts(1).includes("From Board main · Circuit feed") && texts(1).includes("Sheet 1"));
  assert.deepEqual(texts(0).filter((v: string) => /^F\d+$/.test(v)), ["F1", "F2", "F3"], "circuits numbered per sheet, no graph ids");
  const syms = ss[0].prims.filter((p) => p.t === "sym").map((p: any) => p.id);
  assert.ok(syms.includes("nfc15100/agcp") && syms.includes("nfc15100/ddr-30-a") && syms.includes("nfc15100/light-ceiling"));
  assert.ok(ss[1].prims.some((p: any) => p.t === "sym" && p.id === "nfc15100/ddr-30-ac"));
});

test("an end point's symbol: its function's made technical, else its kind's, else a circuit end", () => {
  assert.equal(endpointSymbol({ functions: ["actuators/passive/light"] }, FNS as any), "nfc15100/light-ceiling");
  assert.equal(endpointSymbol({ functions: [], kind: "socket" }, FNS as any), "nfc15100/socket-16a");
  assert.equal(endpointSymbol({ functions: ["other:boiler"] }, FNS as any), "nfc15100/circuit-end");
});

test("the D-LAB-5 frames: A4 when the drawing fits, else A3, else A3 scaled; fields filled, the area left out", () => {
  const a4 = seedFrame("A4", CAP), a3 = seedFrame("A3", CAP);
  assert.deepEqual([a4.w, a4.h, a3.w, a3.h], [297, 210, 420, 297]);
  assert.equal(a4.els.filter((e) => e.t === "area").length, 1);
  assert.equal(pickFrame([a3, a4], { w: 200, h: 120 }).name, "D-LAB-5 A4");
  assert.equal(pickFrame([a3, a4], { w: 300, h: 150 }).name, "D-LAB-5 A3");
  const big = pickFrame([a3, a4], { w: 800, h: 150 });
  assert.equal(big.name, "D-LAB-5 A3");
  assert.equal(scaleText(placement(big, { w: 800, h: 150 }).k), "1:2.1");
  const els = filled(a4, { title: "Single-line diagram — Board main", page: "1/2" });
  assert.ok(!els.some((e) => e.t === "field" || e.t === "area"));
  assert.ok(els.some((e) => e.t === "text" && e.text === "1/2"));
});

test("the DXF: R12, the layers, the frame and the drawing as lines and texts, y counted upwards", () => {
  const s = sheets(D as any, WORDS)[0];
  const f = seedFrame("A4", CAP);
  const flat = flatten(filled(f, { title: "Größe — Schéma" }), s, placement(f, s));
  const dxf = toDxf(flat, f.h);
  assert.match(dxf, /^0\nSECTION\n2\nHEADER\n9\n\$ACADVER\n1\nAC1009/);
  for (const l of ["FRAME", "TITLE_BLOCK", "WIRES", "SYMBOLS", "LABELS"]) assert.match(dxf, new RegExp(`\n2\n${l}\n`));
  assert.match(dxf, /Gr\\U\+00F6\\U\+00DFe/, "beyond ASCII as \\U+XXXX");
  assert.ok(dxf.trimEnd().endsWith("EOF"));
  // the trim's bottom edge sits at y 0 in the DXF
  assert.match(dxf, /LINE\n8\nFRAME\n10\n297\.000\n20\n0\.000/);
});

test("paths flattened: lines, a relative move, a half arc", () => {
  assert.deepEqual(flattenPath("M0 0L10 0l0 5"), [[[0, 0], [10, 0], [10, 5]]]);
  const [arc] = flattenPath("M-5 0A5 5 0 0 1 5 0");
  const last = arc[arc.length - 1], top = arc.reduce((m, p) => Math.min(m, p[1]), 0);
  assert.deepEqual(last, [5, 0]);
  assert.ok(Math.abs(top + 5) < 0.2, "the arc goes up through (0, -5)");
});
