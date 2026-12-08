/**
 * The optional plan of a level (darkfactory ADR 0025): each room's outline in
 * metres, saved as dhc:planGeometry (the area follows as dhc:floorAreaM2),
 * and the devices and points located in each room, saved as dhc:planPosition.
 * Drag a room to move it (its placed items move with it), a corner to
 * reshape it; double-click an edge's middle for a new corner, Alt-click a
 * corner to drop it. Drag an item to place it inside its room; items not yet
 * placed are drawn dashed on a grid. Rooms without an outline are listed
 * under the plan, to be placed on it.
 */
import * as React from "react";
import { area, dropVertex, inside, mark, move, moveVertex, place, spotFor, splitEdge, view, type Pt } from "./plan";
import type { Located, Op, SpaceNode, flatten } from "./model";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
type Drag =
  | { what: "room"; iri: string; mode: "move" | number; from: Pt; start: Pt[] }
  | { what: "item"; iri: string; room: Pt[]; from: Pt; start: Pt }
  | null;
const r2 = (v: number) => Math.round(v * 100) / 100;

export const PlanView: React.FC<{
  all: ReturnType<typeof flatten>; t: TFn; busy: boolean; sel: string; setSel: (iri: string) => void;
  onOps: (ops: Op[]) => void;
}> = ({ all, t, busy, sel, setSel, onOps }) => {
  const levels = all.filter((x) => x.n.kind === "level").map((x) => x.n);
  const selLevel = levels.find((l) => l.iri === sel || l.children.some((c) => c.iri === sel));
  const [levelIri, setLevelIri] = React.useState(selLevel?.iri ?? levels[0]?.iri ?? "");
  const level = levels.find((l) => l.iri === levelIri) ?? levels[0];
  const rooms = (level?.children ?? []).filter((c) => c.kind === "room");
  const [draft, setDraft] = React.useState<Record<string, Pt[]>>({});
  const [spots, setSpots] = React.useState<Record<string, Pt>>({});
  const [drag, setDrag] = React.useState<Drag>(null);
  const [hover, setHover] = React.useState("");
  const svg = React.useRef<SVGSVGElement>(null);

  React.useEffect(() => { setDraft({}); setSpots({}); }, [all]);   // a saved tree replaces the drafts
  const shape = (n: SpaceNode): Pt[] | undefined => draft[n.iri] ?? (n.plan as Pt[] | undefined);
  const drawn = rooms.filter((r) => shape(r));
  const box = React.useMemo(() => view(rooms.map((r) => (r.plan as Pt[] | undefined)).filter(Boolean) as Pt[][]), [rooms]);

  /** Where an item is drawn: being dragged, saved, or on the room's grid (dashed). */
  const spotOf = (l: Located, room: SpaceNode, idx: number): { at: Pt; placed: boolean } => {
    if (spots[l.iri]) return { at: spots[l.iri], placed: true };
    const p = shape(room)!;
    if (l.at) {
      // a room being dragged carries its placed items with it
      if (drag?.what === "room" && drag.mode === "move" && drag.iri === room.iri && draft[room.iri]) {
        const dx = draft[room.iri][0][0] - drag.start[0][0], dy = draft[room.iri][0][1] - drag.start[0][1];
        return { at: [l.at[0] + dx, l.at[1] + dy], placed: true };
      }
      return { at: l.at, placed: true };
    }
    return { at: spotFor(p, idx), placed: false };
  };

  const at = (e: React.PointerEvent): Pt => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const downRoom = (e: React.PointerEvent, n: SpaceNode, mode: "move" | number) => {
    if (busy) return;
    e.stopPropagation();
    const pts = shape(n)!;
    if (typeof mode === "number" && e.altKey) { const next = dropVertex(pts, mode); if (next !== pts) onOps([{ op: "geometry", iri: n.iri, points: next }]); return; }
    setSel(n.iri);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ what: "room", iri: n.iri, mode, from: at(e), start: pts });
  };
  const downItem = (e: React.PointerEvent, l: Located, room: SpaceNode, start: Pt) => {
    if (busy) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ what: "item", iri: l.iri, room: shape(room)!, from: at(e), start });
  };
  const moving = (e: React.PointerEvent) => {
    if (!drag) return;
    const [x, y] = at(e);
    const dx = x - drag.from[0], dy = y - drag.from[1];
    if (drag.what === "item") {
      const next: Pt = [r2(drag.start[0] + dx), r2(drag.start[1] + dy)];
      if (inside(next, drag.room)) setSpots((s) => ({ ...s, [drag.iri]: next }));    // it stays in its room
      return;
    }
    setDraft((d) => ({ ...d, [drag.iri]: drag.mode === "move" ? move(drag.start, dx, dy) : moveVertex(drag.start, drag.mode as number, dx, dy) }));
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.what === "item") {
      const p = spots[drag.iri];
      if (p && (p[0] !== drag.start[0] || p[1] !== drag.start[1])) onOps([{ op: "place", iri: drag.iri, at: p }]);
      return;
    }
    const pts = draft[drag.iri];
    if (!pts || JSON.stringify(pts) === JSON.stringify(drag.start)) return;
    const ops: Op[] = [{ op: "geometry", iri: drag.iri, points: pts }];
    if (drag.mode === "move") {
      const dx = pts[0][0] - drag.start[0][0], dy = pts[0][1] - drag.start[0][1];
      const room = rooms.find((r) => r.iri === drag.iri);
      for (const l of room?.located ?? []) if (l.at) ops.push({ op: "place", iri: l.iri, at: [r2(l.at[0] + dx), r2(l.at[1] + dy)] });
    }
    onOps(ops);
  };

  if (!levels.length) return <p className="ov-dim">{t("sp.plan.noLevels")}</p>;
  const stroke = Math.max(box.w, box.h) / 300;

  return (
    <div className="sp-plan">
      <div className="sp-bar">
        <label className="sp-field">
          <span>{t("sp.plan.level")}</span>
          <select className="inv-select" value={level?.iri ?? ""} onChange={(e) => setLevelIri(e.target.value)}>
            {levels.map((l) => <option key={l.iri} value={l.iri}>{l.label}</option>)}
          </select>
        </label>
        <span className="ov-dim">{t("sp.plan.help")}</span>
      </div>
      <svg ref={svg} className="sp-plan__svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} onPointerMove={moving} onPointerUp={up} onPointerLeave={up}
        role="img" aria-label={t("sp.plan.aria", { level: level?.label ?? "" })}>
        <defs>
          <pattern id="sp-grid" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M 1 0 L 0 0 0 1" fill="none" className="sp-plan__grid" strokeWidth={stroke / 2} />
          </pattern>
        </defs>
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="url(#sp-grid)" />
        {drawn.map((r) => {
          const p = shape(r)!;
          const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length;
          const on = sel === r.iri;
          return (
            <g key={r.iri} className={`sp-plan__room ${on ? "is-sel" : ""}`}>
              <polygon points={p.map((q) => q.join(",")).join(" ")} strokeWidth={stroke * 1.5} onPointerDown={(e) => downRoom(e, r, "move")} />
              <text x={cx} y={cy} fontSize={stroke * 11} textAnchor="middle" pointerEvents="none">{r.label}</text>
              <text x={cx} y={cy + stroke * 14} fontSize={stroke * 9} textAnchor="middle" pointerEvents="none" className="sp-plan__m2">{area(p)} m²</text>
              {on && p.map((q, i) => {
                const n = p[(i + 1) % p.length];
                return (
                  <React.Fragment key={i}>
                    <circle cx={(q[0] + n[0]) / 2} cy={(q[1] + n[1]) / 2} r={stroke * 3} className="sp-plan__mid"
                      onDoubleClick={() => !busy && onOps([{ op: "geometry", iri: r.iri, points: splitEdge(p, i) }])}><title>{t("sp.plan.split")}</title></circle>
                    <circle cx={q[0]} cy={q[1]} r={stroke * 4} className="sp-plan__corner" onPointerDown={(e) => downRoom(e, r, i)}><title>{t("sp.plan.corner")}</title></circle>
                  </React.Fragment>
                );
              })}
            </g>
          );
        })}
        {/* the devices and points, above every room so they can always be grabbed */}
        {drawn.map((r) => r.located.map((l, i) => {
          const { at: q, placed } = spotOf(l, r, i);
          const rad = Math.max(0.16, stroke * 5);
          return (
            <g key={l.iri} className={`sp-plan__item ${placed ? "" : "is-loose"} ${hover === l.iri ? "is-hover" : ""}`}
              onPointerDown={(e) => downItem(e, l, r, q)} onPointerEnter={() => setHover(l.iri)} onPointerLeave={() => setHover("")}>
              <circle cx={q[0]} cy={q[1]} r={rad} strokeWidth={stroke} />
              <text x={q[0]} y={q[1] + rad * 0.35} fontSize={rad} textAnchor="middle" pointerEvents="none">{mark(l.types)}</text>
              {hover === l.iri && (
                <text x={q[0]} y={q[1] - rad * 1.4} fontSize={stroke * 9} textAnchor="middle" pointerEvents="none" className="sp-plan__itemname">{l.label || l.id}</text>
              )}
              <title>{`${l.label || l.id} · ${l.types[0] ?? ""}${placed ? "" : ` · ${t("sp.plan.notPlaced")}`}`}</title>
            </g>
          );
        }))}
      </svg>
      <div className="sp-plan__rest">
        {rooms.filter((r) => !shape(r)).map((r) => (
          <button key={r.iri} type="button" className="ov-chip" disabled={busy} title={t("sp.plan.place")}
            onClick={() => onOps([{ op: "geometry", iri: r.iri, points: place(drawn.map((x) => shape(x)!), Number(r.fields["dhc:floorAreaM2"]) || undefined) }])}>
            + {r.label}{r.located.length ? ` (${r.located.length})` : ""}
          </button>
        ))}
        {sel && drawn.some((r) => r.iri === sel) && (
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => onOps([{ op: "geometry", iri: sel, points: null }])}>{t("sp.plan.clear")}</button>
        )}
        {!rooms.length && <span className="ov-dim">{t("sp.plan.noRooms")}</span>}
      </div>
    </div>
  );
};
