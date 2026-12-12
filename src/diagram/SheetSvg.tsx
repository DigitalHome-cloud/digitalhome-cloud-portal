import * as React from "react";
import { Element, type El } from "../labels/LabelDesign";
import { symbolById } from "../labels/symbols";
import type { Prim, Sheet } from "./sheet";

const FONT = "Inter, Arial, sans-serif";

/** A diagram primitive in SVG: mm, black on white, the symbols at 1:1. */
function PrimSvg({ p }: { p: Prim }) {
  switch (p.t) {
    case "line": return <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="#000" strokeWidth={0.3} strokeLinecap="round" />;
    case "rect": return <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="none" stroke="#000" strokeWidth={0.2} />;
    case "text": return <text x={p.x} y={p.y} fontSize={p.s} fontWeight={p.bold ? 700 : 400} textAnchor={p.a ?? "start"} fontFamily={FONT} fill="#000">{p.v}</text>;
    case "sym": {
      const hit = symbolById(p.id);
      if (!hit) return null;
      return (
        <g transform={`translate(${p.x} ${p.y})`}>
          <path d={hit.s.d} fill="none" stroke="#000" strokeWidth={0.3} strokeLinecap="round" strokeLinejoin="round" />
          {hit.s.texts?.map((x, i) => <text key={i} x={x.x} y={x.y} fontSize={x.s} textAnchor={x.a ?? "start"} fontFamily={FONT} fill="#000">{x.v}</text>)}
        </g>
      );
    }
  }
}

/** One sheet: the frame (its fields already filled) and the board's diagram placed in its area. */
export const SheetSvg = React.forwardRef<SVGSVGElement, {
  frame: { w: number; h: number; els: El[] }; sheet: Sheet; place: { x: number; y: number; k: number }; style?: React.CSSProperties;
}>(({ frame, sheet, place, style }, ref) => (
  <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={`${frame.w}mm`} height={`${frame.h}mm`} viewBox={`0 0 ${frame.w} ${frame.h}`}
    style={style} role="img" aria-label={sheet.board.label}>
    <rect x={0} y={0} width={frame.w} height={frame.h} fill="#fff" />
    {frame.els.map((e, i) => <Element key={i} e={e} />)}
    <g transform={`translate(${place.x} ${place.y}) scale(${place.k})`}>
      {sheet.prims.map((p, i) => <PrimSvg key={i} p={p} />)}
    </g>
  </svg>
));
SheetSvg.displayName = "SheetSvg";
