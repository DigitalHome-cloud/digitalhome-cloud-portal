// The boards page's pure parts (darkfactory ADR 0027): the board tree, the
// RCD groups, the rail grid and what fits where. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardTree, facts, findingsFor, fits, grid, groups, itemOf, type Board, type Circuit, type Rcd } from "../../src/boards/model.ts";

const item = (id: string, kind: string, modules: number, row?: number, slot?: number, extra = {}) =>
  ({ iri: `x/${id}`, id, kind, label: id, modules, ...(row ? { row, slot } : {}), ...extra });
const board = (id: string, items: any[], o: Partial<Board> = {}): Board =>
  ({ iri: `x/${id}`, id, kind: "board", label: id, rows: 1, modulesPerRow: 8, capacity: 8, used: 0, fields: [], items, ...o });

const main = board("main", [item("r1", "rcd", 2, 1, 1, { rating: 40, sensitivity: 30, rcdType: "A" }), item("b1", "breaker", 1, 1, 3, { circuit: "c1", rating: 16 }), item("bf", "breaker", 3, undefined, undefined, { circuit: "feed" })]);
const sub = board("upper", [], { fedBy: { circuit: "feed", from: "main" } });
const cab = board("cab", [], { kind: "cabinet" });
const circuits: Circuit[] = [
  { iri: "x/c1", id: "c1", label: "Kitchen", phase: 1, dedicated: false, rcd: "r1", board: "main", breaker: "b1" },
  { iri: "x/feed", id: "feed", label: "Feed", type: "sub_board_feed", phase: 3, dedicated: true, board: "main", breaker: "bf", feeds: "upper" },
];
const rcds: Rcd[] = [{ ...item("r1", "rcd", 2, 1, 1), circuits: ["c1"] }];

test("lists the meter cabinet, then each board followed by the sub-boards it feeds", () => {
  assert.deepEqual(boardTree([sub, main, cab]).map(({ b, depth }) => [b.id, depth]), [["cab", 0], ["main", 0], ["upper", 1]]);
  // a sub-board whose feed is on no board is still shown
  const lost = board("lost", [], { fedBy: { circuit: "gone" } });
  assert.deepEqual(boardTree([main, lost]).map(({ b }) => b.id), ["main", "lost"]);
});

test("gives an RCD and the breakers of its circuits one group", () => {
  const g = groups(rcds, circuits);
  assert.equal(g.get("r1"), 0);
  assert.equal(g.get("b1"), 0);
  assert.equal(g.get("bf"), undefined);
});

test("knows which slots are taken, and what fits where", () => {
  assert.deepEqual(grid(main)[0], ["r1", "r1", "b1", null, null, null, null, null]);
  const feed = main.items.find((i) => i.id === "bf")!;
  assert.equal(fits(main, feed, 1, 4), true);
  assert.equal(fits(main, feed, 1, 2), false);       // over the RCD
  assert.equal(fits(main, feed, 1, 7), false);       // past the end of the row
  assert.equal(fits(main, feed, 2, 1), false);       // no second row
  // an item may move over its own slots
  assert.equal(fits(main, main.items[0], 1, 1), true);
});

test("finds a circuit's breaker, worst findings first, and an item's values", () => {
  assert.equal(itemOf([main, sub], circuits, "c1")?.item.id, "b1");
  assert.equal(itemOf([main, sub], circuits, "r1")?.board.id, "main");
  assert.equal(itemOf([main], circuits, "nothing"), null);
  const f = findingsFor([
    { severity: "warning", rule: "board-reserve", item: "main", label: "main", message: "w" },
    { severity: "error", rule: "x", item: "main", label: "main", message: "e" },
    { severity: "error", rule: "x", item: "upper", label: "upper", message: "other" },
  ], ["main"]);
  assert.deepEqual(f.map((x) => x.message), ["e", "w"]);
  assert.equal(facts(main.items[0]), "40 A · 30 mA · A");
});
