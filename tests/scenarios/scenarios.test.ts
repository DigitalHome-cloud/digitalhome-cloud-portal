// The scenarios page's pure parts, and which configuration an editor page opens. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amount, costRows, free, opening, rounds, spec, tally, toggle, type Row, type Side } from "../../src/scenarios/model.ts";
import { startWith } from "../../src/utils/sources.ts";

const row = (letter: string, round: number, x: Partial<Row> = {}): Row => ({ id: `${letter}${round}`, label: `Electrical ${letter}${round}`, series: "Electrical", round, letter, from: null, status: "open", version: 1,
  asIs: { id: "p01", label: "Rooms" }, behind: false, verdict: null, note: null, notes: [], labour: [], ...x });

test("the newest round is on top, and its first two still in play are opened", () => {
  const rows = [row("A", 1), row("B", 1, { verdict: "kept" }), row("A", 2, { verdict: "dropped" }), row("B", 2), row("C", 2)];
  assert.deepEqual(rounds(rows).map((g) => [g.round, g.rows.length]), [[2, 3], [1, 2]]);
  assert.deepEqual(opening(rows), ["B2", "C2"]);
  assert.deepEqual(opening([row("A", 1, { verdict: "dropped" })]), ["A1"]);
  assert.deepEqual(opening([]), []);
});

test("at most two are picked, the earlier one left", () => {
  const rows = [row("A", 1), row("B", 1), row("C", 1)];
  assert.deepEqual(toggle(["B1"], "A1", rows), ["A1", "B1"]);
  assert.deepEqual(toggle(["A1", "B1"], "C1", rows), ["A1", "C1"]);
  assert.deepEqual(toggle(["A1", "B1"], "A1", rows), ["B1"]);
});

test("a part only one side needs is none on the other", () => {
  const side = (lines: unknown[]) => ({ cost: { lines } }) as unknown as Side;
  const r = costRows([side([{ key: "x", count: 2, what: {} }]), side([{ key: "x", count: 1, what: {} }, { key: "y", count: 3, what: {} }])]);
  assert.deepEqual(r.map((l) => [l.key, l.counts]), [["x", [2, 1]], ["y", [0, 3]]]);
});

test("amounts as people type them; what is none is refused, not read as zero", () => {
  assert.deepEqual(["12,50", "1 200.5", "€ 3", "", "abc", "-4", "1,2,3"].map(amount), [12.5, 1200.5, 3, null, undefined, undefined, undefined]);
});

test("work is counted by kind, parts are told apart by their figures, space by share", () => {
  assert.deepEqual(tally([{ group: "circuit", label: "a", change: "added" }, { group: "circuit", label: "b", change: "added" }, { group: "board", label: "c", change: "removed" }]),
    [{ group: "circuit", added: 2, removed: 0, changed: 0 }, { group: "board", added: 0, removed: 1, changed: 0 }]);
  assert.equal(spec({ rating: 40, sensitivity: 30, rcdType: "A" }), "40 A · 30 mA · A");
  assert.equal(free({ boards: 1, modules: 39, used: 26, rcds: 3, circuits: 15, points: 4 }), 33);
  assert.equal(free({ boards: 0, modules: 0, used: 0, rcds: 0, circuits: 0, points: 0 }), 0);
});

test("an editor page opens a scenario only when the address asks for it", () => {
  const list = [{ id: "live", option: false }, { id: "p1", option: true }, { id: "p2", option: true, scenario: true }];
  assert.equal(startWith(list, ""), "p1");
  assert.equal(startWith(list, "?home=X&option=p2"), "p2");
  assert.equal(startWith(list, "?option=gone"), "p1");
  assert.equal(startWith([list[0], list[2]], ""), "live");
  assert.equal(startWith([], ""), "");
});
