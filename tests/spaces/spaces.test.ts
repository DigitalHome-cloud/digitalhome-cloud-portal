// The spaces page's pure parts (darkfactory ADR 0025): the guide's ops, the
// pickers, form values and the plan's geometry. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldValue, flatten, guideLevels, guideOps, isOutbuilding, offered, siblings, targets, type Rules, type Tree } from "../../src/spaces/model.ts";
import { area, dropVertex, inside, mark, move, moveVertex, nearestEdge, openingOn, place, rect, sharedEdges, spotFor, splitEdge, swing } from "../../src/spaces/plan.ts";

const D = "https://digitalhome.cloud/ontology#", R = "https://w3id.org/rec#";
const L = (en: string) => ({ en, de: en, fr: en });
const RULES: Rules = {
  under: { site: ["building", "outdoor"], building: ["level"], level: ["room"], outdoor: ["outdoor"], room: [] },
  classes: {
    [D + "DigitalHome"]: { kind: "site", label: L("Home"), fields: [] },
    [D + "DetachedHouse"]: { kind: "building", label: L("Detached house"), fields: [] },
    [D + "Garden"]: { kind: "outdoor", label: L("Garden"), fields: [{ iri: D + "fenced", type: "boolean", label: L("Fenced") }] },
    [D + "Outbuilding"]: { kind: "building", label: L("Outbuilding"), fields: [] },
    [D + "Greenhouse"]: { kind: "building", label: L("Greenhouse"), group: D + "Outbuilding", fields: [] },
    [R + "Level"]: { kind: "level", label: L("Level"), fields: [{ iri: D + "levelNumber", type: "integer", label: L("Level number") }] },
    [R + "BasementLevel"]: { kind: "level", label: L("Basement"), fields: [] },
    [R + "Bedroom"]: { kind: "room", label: L("Bedroom"), fields: [{ iri: D + "floorAreaM2", type: "decimal", label: L("Area") }] },
    [D + "Kitchen"]: { kind: "room", label: L("Kitchen"), fields: [] },
  },
};
const node = (iri: string, cls: string, kind: any, label: string, children: any[] = []) => ({ iri, id: iri, cls, kind, label, fields: {}, children, located: [] });
const TREE: Tree = {
  site: node("s", "dhc:DigitalHome", "site", "Home", [
    node("b", "dhc:DetachedHouse", "building", "House", [
      node("l0", "rec:Level", "level", "Ground", [node("k", "dhc:Kitchen", "room", "Kitchen")]),
      node("l1", "rec:Level", "level", "Upper"),
    ]),
  ]),
  loose: [], suggestions: [],
};

test("the guide makes the home, the house, its levels and numbered rooms, in one list", () => {
  const names = { basement: "Basement", ground: "Ground floor", upper: (n: number) => `Floor ${n}`, attic: "Attic" };
  const levels = guideLevels(2, true, false, names);
  assert.deepEqual(levels.map((l) => [l.label, l.number]), [["Basement", -1], ["Ground floor", 0], ["Floor 1", 1]]);
  levels[1].rooms = ["dhc:Kitchen", "rec:Bedroom", "rec:Bedroom"];
  const kept = guideLevels(1, false, true, names, levels);
  assert.deepEqual(kept[0].rooms, ["dhc:Kitchen", "rec:Bedroom", "rec:Bedroom"]);
  const ops = guideOps({ home: "Our home", house: "dhc:DetachedHouse", building: "", levels, outbuildings: [], outdoor: ["dhc:Garden"] }, null, RULES, "en");
  assert.deepEqual(ops[0], { op: "add", cls: "dhc:DigitalHome", label: "Our home", ref: "site" });
  assert.equal(ops[1].op === "add" && ops[1].parent, "$site");
  const rooms = ops.filter((o) => o.op === "add" && o.parent === "$l1").map((o) => (o as { label: string }).label);
  assert.deepEqual(rooms, ["Kitchen", "Bedroom 1", "Bedroom 2"]);
  assert.equal(ops.at(-1)!.op === "add" && (ops.at(-1) as { parent: string }).parent, "$site");
  // a home that exists is kept
  assert.equal(guideOps({ home: "", house: "dhc:DetachedHouse", building: "Barn", levels: [], outbuildings: [], outdoor: [] }, TREE, RULES, "en")[0].op === "add"
    && (guideOps({ home: "", house: "dhc:DetachedHouse", building: "Barn", levels: [], outbuildings: [], outdoor: [] }, TREE, RULES, "en")[0] as { parent: string }).parent, "s");
});

test("offers only what the rules allow at each place", () => {
  assert.deepEqual(offered(RULES, null, null, "en").map((c) => c.cls), ["dhc:DigitalHome"]);
  assert.deepEqual([...new Set(offered(RULES, TREE, null, "en").map((c) => c.kind))], ["building", "outdoor"]);
  const b = flatten(TREE).find((x) => x.n.iri === "b")!.n;
  assert.deepEqual(offered(RULES, TREE, b, "en").map((c) => c.cls), ["rec:BasementLevel", "rec:Level"]);
  const k = flatten(TREE).find((x) => x.n.iri === "k")!.n;
  assert.deepEqual(siblings(RULES, k, "en").map((c) => c.cls), ["rec:Bedroom", "dhc:Kitchen"]);
  assert.deepEqual(targets(RULES, TREE, k).map((p) => p.iri), ["l0", "l1"]);
  assert.deepEqual(targets(RULES, TREE, b).map((p) => p.iri), ["s"]);
});

test("reads form values by the field's type", () => {
  const f = (type: any) => ({ iri: "x", type, label: L("x") });
  assert.equal(fieldValue(f("decimal"), "12,5"), 12.5);
  assert.equal(fieldValue(f("integer"), "-1"), -1);
  assert.equal(fieldValue(f("integer"), ""), null);
  assert.throws(() => fieldValue(f("integer"), "1.5"));
  assert.equal(fieldValue(f("boolean"), true), true);
});

test("draws rooms on a 10 cm grid and measures them", () => {
  const r = rect(0, 0, 4, 3);
  assert.equal(area(r), 12);
  assert.deepEqual(move(r, 1.04, 0)[0], [1, 0]);
  const l = moveVertex(splitEdge(r, 1), 2, -1, 0);    // a corner pulled in: an L
  assert.equal(l.length, 5);
  assert.equal(area(l), 10.5);
  assert.equal(dropVertex(l, 2).length, 4);
  assert.equal(dropVertex(rect(0, 0, 1, 1).slice(0, 3), 0).length, 3);
  const next = place([r], 9);
  assert.equal(next[0][0], 4.5);
  assert.equal(area(next), 9);
});

test("puts devices and points inside their room", () => {
  const r = rect(0, 0, 3, 2);
  assert.equal(inside([1, 1], r), true);
  assert.equal(inside([4, 1], r), false);
  const spots = [0, 1, 2, 3, 4, 5, 6].map((i) => spotFor(r, i));
  for (const p of spots) assert.equal(inside(p, r), true);
  assert.deepEqual(spots[0], [0.4, 0.4]);
  assert.equal(new Set(spots.map((p) => p.join())).size > 3, true);
  assert.deepEqual(spotFor(rect(0, 0, 0.5, 0.5), 3), [0.25, 0.25]);  // too small for a grid: the middle
  assert.equal(mark(["dhc:SocketOutlet"]), "SO");
  assert.equal(mark(["brick:Light"]), "LI");
  assert.equal(mark([]), "•");
});

test("draws walls, doors and windows", () => {
  const a = rect(0, 0, 4, 3), b = rect(4, 0, 3, 3), c = rect(0, 5, 2, 2);
  const shared = sharedEdges([a, b, c]);
  assert.deepEqual(shared[0], [false, true, false, false]);            // a's east wall is b's west wall
  assert.deepEqual(shared[1], [false, false, false, true]);
  assert.deepEqual(shared[2], [false, false, false, false]);
  const e = nearestEdge([3.9, 1.2], a);
  assert.equal(e.i, 1);
  assert.deepEqual(e.foot, [4, 1.2]);
  const d = openingOn(a, [4, 0.1], 0.9);                               // near a corner: the gap stays on the wall
  assert.equal(d.edge, 1);
  assert.deepEqual(d.a.map((v) => Math.round(v * 100) / 100), [4, 0]);
  assert.deepEqual(d.b.map((v) => Math.round(v * 100) / 100), [4, 0.9]);
  assert.deepEqual(d.n, [-1, 0]);                                       // into the room
  const s = swing(d.a, d.b, d.n);
  assert.deepEqual(s.leaf.map((v) => Math.round(v * 100) / 100), [3.1, 0]);
  assert.equal(s.arc.length, 13);
  assert.deepEqual(s.arc[0].map((v) => Math.round(v * 100) / 100), [4, 0.9]);
});

test("outbuildings are told from houses, and the guide puts them and the outdoor areas on the site", () => {
  assert.equal(isOutbuilding(RULES, "dhc:Greenhouse"), true);
  assert.equal(isOutbuilding(RULES, "dhc:Outbuilding"), true);
  assert.equal(isOutbuilding(RULES, "dhc:DetachedHouse"), false);
  const ops = guideOps({ home: "", house: "dhc:DetachedHouse", building: "", levels: [], outbuildings: ["dhc:Greenhouse"], outdoor: ["dhc:Garden"] }, TREE, RULES, "en");
  assert.deepEqual(ops.slice(1).map((o) => [(o as { cls: string }).cls, (o as { parent: string }).parent]), [["dhc:Greenhouse", "s"], ["dhc:Garden", "s"]]);
});

test("an outdoor area takes zones: outdoor areas inside it", () => {
  const withGarden: Tree = { ...TREE, site: { ...TREE.site!, children: [...TREE.site!.children, node("g", "dhc:Garden", "outdoor", "Garden")] } };
  const garden = withGarden.site!.children[1] as any;
  assert.deepEqual(offered(RULES, withGarden, garden, "en").map((c) => c.cls), ["dhc:Garden"]);
});
