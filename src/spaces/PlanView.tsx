/**
 * The optional plan of a level (darkfactory ADR 0025): each room's outline in
 * metres, saved as dhc:planGeometry (the area follows as dhc:floorAreaM2).
 * Drag a room to move it, a corner to reshape it; double-click an edge's
 * middle for a new corner, Alt-click a corner to drop it. Rooms without an
 * outline are listed under the plan, to be placed on it.
 */
import * as React from "react";
import { area, dropVertex, move, moveVertex, place, splitEdge, view, type Pt } from "./plan";
import type { SpaceNode, flatten } from "./model";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
type Drag = { iri: string; mode: "move" | number; from: Pt; start: Pt[] } | null;

export const PlanView: React.FC<{
  all: ReturnType<typeof flatten>; t: TFn; busy: boolean; sel: string; setSel: (iri: string) => void;
  onGeometry: (iri: string, points: Pt[] | null) => void;
}> = ({ all, t, busy, sel, setSel, onGeometry }) => {
  const levels = all.filter((x) => x.n.kind === "level").map((x) => x.n);
  const selLevel = levels.find((l) => l.iri === sel || l.children.some((c) => c.iri === sel));
  const [levelIri, setLevelIri] = React.useState(selLevel?.iri ?? levels[0]?.iri ?? "");
  const level = levels.find((l) => l.iri === levelIri) ?? levels[0];
  const rooms = (level?.children ?? []).filter((c) => c.kind === "room");
  const [draft, setDraft] = React.useState<Record<string, Pt[]>>({});
  const [drag, setDrag] = React.useState<Drag>(null);
  const svg = React.useRef<SVGSVGElement>(null);

  React.useEffect(() => setDraft({}), [all]);           // a saved tree replaces the drafts
  const shape = (n: SpaceNode): Pt[] | undefined => draft[n.iri] ?? (n.plan as Pt[] | undefined);
  const drawn = rooms.filter((r) => shape(r));
  const box = React.useMemo(() => view(rooms.map((r) => (r.plan as Pt[] | undefined)).filter(Boolean) as Pt[][]), [rooms]);

  const at = (e: React.PointerEvent): Pt => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const down = (e: React.PointerEvent, n: SpaceNode, mode: "move" | number) => {
    if (busy) return;
    e.stopPropagation();
    const pts = shape(n)!;
    if (typeof mode === "number" && e.altKey) { const next = dropVertex(pts, mode); if (next !== pts) onGeometry(n.iri, next); return; }
    setSel(n.iri);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ iri: n.iri, mode, from: at(e), start: pts });
  };
  const moving = (e: React.PointerEvent) => {
    if (!drag) return;
    const [x, y] = at(e);
    const dx = x - drag.from[0], dy = y - drag.from[1];
    setDraft((d) => ({ ...d, [drag.iri]: drag.mode === "move" ? move(drag.start, dx, dy) : moveVertex(drag.start, drag.mode as number, dx, dy) }));
  };
  const up = () => {
    if (!drag) return;
    const pts = draft[drag.iri];
    setDrag(null);
    if (pts && JSON.stringify(pts) !== JSON.stringify(drag.start)) onGeometry(drag.iri, pts);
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
              <polygon points={p.map((q) => q.join(",")).join(" ")} strokeWidth={stroke * 1.5} onPointerDown={(e) => down(e, r, "move")} />
              <text x={cx} y={cy} fontSize={stroke * 11} textAnchor="middle" pointerEvents="none">{r.label}</text>
              <text x={cx} y={cy + stroke * 14} fontSize={stroke * 9} textAnchor="middle" pointerEvents="none" className="sp-plan__m2">{area(p)} m²</text>
              {on && p.map((q, i) => {
                const n = p[(i + 1) % p.length];
                return (
                  <React.Fragment key={i}>
                    <circle cx={(q[0] + n[0]) / 2} cy={(q[1] + n[1]) / 2} r={stroke * 3} className="sp-plan__mid"
                      onDoubleClick={() => !busy && onGeometry(r.iri, splitEdge(p, i))}><title>{t("sp.plan.split")}</title></circle>
                    <circle cx={q[0]} cy={q[1]} r={stroke * 4} className="sp-plan__corner" onPointerDown={(e) => down(e, r, i)}><title>{t("sp.plan.corner")}</title></circle>
                  </React.Fragment>
                );
              })}
            </g>
          );
        })}
      </svg>
      <div className="sp-plan__rest">
        {rooms.filter((r) => !shape(r)).map((r) => (
          <button key={r.iri} type="button" className="ov-chip" disabled={busy} title={t("sp.plan.place")}
            onClick={() => onGeometry(r.iri, place(drawn.map((x) => shape(x)!), Number(r.fields["dhc:floorAreaM2"]) || undefined))}>
            + {r.label}
          </button>
        ))}
        {sel && drawn.some((r) => r.iri === sel) && (
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => onGeometry(sel, null)}>{t("sp.plan.clear")}</button>
        )}
        {!rooms.length && <span className="ov-dim">{t("sp.plan.noRooms")}</span>}
      </div>
    </div>
  );
};
