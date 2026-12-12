/**
 * A sheet in its frame as an AutoCAD R12 ASCII DXF (opens in LibreCAD, QCAD,
 * AutoCAD): lines and texts on the layers FRAME, TITLE_BLOCK, WIRES, SYMBOLS
 * and LABELS, in mm. The symbols are the Portal's own paths, flattened.
 */
import type { El } from "../labels/LabelDesign";
import { symbolById } from "../labels/symbols.ts";
import { flattenPath, type Pt } from "./path.ts";
import type { Prim, Sheet } from "./sheet";

type Flat =
  | { t: "line"; a: Pt; b: Pt; layer: string }
  | { t: "text"; at: Pt; s: number; v: string; align: "start" | "middle" | "end"; layer: string };

const LAYERS: Array<[string, number]> = [["FRAME", 7], ["TITLE_BLOCK", 7], ["WIRES", 5], ["SYMBOLS", 7], ["LABELS", 3]];

/** The frame's (filled) elements and the sheet placed at (x, y) and scale k, as lines and texts, y downwards. */
export function flatten(frameEls: El[], sheet: Sheet, place: { x: number; y: number; k: number }): Flat[] {
  const out: Flat[] = [];
  const L = (a: Pt, b: Pt, layer: string) => out.push({ t: "line", a, b, layer });
  const rect = (x: number, y: number, w: number, h: number, layer: string) => {
    L([x, y], [x + w, y], layer); L([x + w, y], [x + w, y + h], layer); L([x + w, y + h], [x, y + h], layer); L([x, y + h], [x, y], layer);
  };
  const symbol = (id: string, x: number, y: number, k: number, layer: string) => {
    const hit = symbolById(id);
    if (!hit) return;
    for (const poly of flattenPath(hit.s.d)) for (let i = 1; i < poly.length; i++) L([x + poly[i - 1][0] * k, y + poly[i - 1][1] * k], [x + poly[i][0] * k, y + poly[i][1] * k], layer);
    for (const tx of hit.s.texts ?? []) out.push({ t: "text", at: [x + tx.x * k, y + tx.y * k], s: tx.s * k, v: tx.v, align: tx.a === "middle" ? "middle" : "start", layer });
  };

  for (const e of frameEls) {
    const layer = e.t === "text" ? "TITLE_BLOCK" : "FRAME";
    if (e.t === "line") L([e.x, e.y], [e.x2, e.y2], layer);
    else if (e.t === "rect") rect(e.x, e.y, e.w, e.h, layer);
    else if (e.t === "text") out.push({ t: "text", at: [e.x, e.y], s: e.size, v: e.text, align: e.align ?? "start", layer });
    else if (e.t === "symbol") {
      const hit = symbolById(e.id);
      const box = hit?.s.box ?? [0, 0, 24, 24];
      const k = e.size / Math.max(box[2], box[3]);
      symbol(e.id, e.x - box[0] * k, e.y - box[1] * k, k, layer);
    } else if (e.t === "qr") rect(e.x, e.y, e.size, e.size, layer);
  }

  const { x: ox, y: oy, k } = place;
  const P = (x: number, y: number): Pt => [ox + x * k, oy + y * k];
  for (const p of sheet.prims as Prim[]) {
    if (p.t === "line") L(P(p.x1, p.y1), P(p.x2, p.y2), p.layer);
    else if (p.t === "rect") { const a = P(p.x, p.y); rect(a[0], a[1], p.w * k, p.h * k, p.layer); }
    else if (p.t === "text") out.push({ t: "text", at: P(p.x, p.y), s: p.s * k, v: p.v, align: p.a ?? "start", layer: p.layer });
    else if (p.t === "sym") { const a = P(p.x, p.y); symbol(p.id, a[0], a[1], k, p.layer); }
  }
  return out;
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
/** R12 texts are code-page bound: anything beyond ASCII as \U+XXXX, which AutoCAD and LibreCAD read. */
const enc = (s: string) => [...s].map((c) => (c.charCodeAt(0) < 128 ? c : `\\U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`)).join("");

/** The DXF text of a page `h` mm tall (y is flipped: DXF counts upwards). */
export function toDxf(flat: Flat[], h: number): string {
  const o: string[] = [];
  const g = (code: number | string, v: string | number) => o.push(String(code), String(v));
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 4); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, LAYERS.length);
  for (const [name, color] of LAYERS) { g(0, "LAYER"); g(2, name); g(70, 0); g(62, color); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  for (const f of flat) {
    if (f.t === "line") {
      g(0, "LINE"); g(8, f.layer); g(10, n(f.a[0])); g(20, n(h - f.a[1])); g(30, "0.0"); g(11, n(f.b[0])); g(21, n(h - f.b[1])); g(31, "0.0");
    } else {
      g(0, "TEXT"); g(8, f.layer); g(10, n(f.at[0])); g(20, n(h - f.at[1])); g(30, "0.0"); g(40, n(f.s)); g(1, enc(f.v));
      if (f.align !== "start") { g(72, f.align === "middle" ? 1 : 2); g(11, n(f.at[0])); g(21, n(h - f.at[1])); g(31, "0.0"); }
    }
  }
  g(0, "ENDSEC"); g(0, "EOF");
  return o.join("\n") + "\n";
}
