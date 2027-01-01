/**
 * The plan of a level (darkfactory ADR 0025), in metres on a 10 cm grid.
 *
 * - Rooms: their outline (dhc:planGeometry, the area following as
 *   dhc:floorAreaM2). Drag a room to move it (its placed items and openings
 *   move with it), a corner to reshape it; double-click an edge's middle for
 *   a new corner, Alt-click a corner to drop it.
 * - Zones (rec:Zone): in a room, or over several rooms of the level; dashed
 *   outlines without walls, over the rooms. A room's zones move with it.
 *   With the zone tool, drag a rectangle: over one room it is a zone in it,
 *   over several a zone on the level that spans them.
 * - Walls: the outlines, drawn as walls: an edge another room shares is an
 *   inner wall, any other an outer one.
 * - Doors and windows (rec:Door, rec:Window with dhc:planOpening): with the
 *   door or window tool, click a wall; drag one to slide it along its room's
 *   walls; select one to change its width or remove it.
 * - Devices and points located in a room (dhc:planPosition): drag one to
 *   place it inside its room; those not placed yet sit dashed on a grid.
 * - Zoom with the buttons or the wheel, pan by dragging the background, and
 *   full screen.
 * - The site: the buildings and outdoor areas on the home's plot, as outlines
 *   (no walls, doors or windows), on a 5 m grid. An outdoor area's zones (a
 *   permaculture garden's beds, a pool area's pool) are drawn over it and
 *   move with it. Under them lie the plot's parcels from the official
 *   cadastre (ADR 0035): shown and taken off here, never dragged.
 */
import * as React from "react";
import {
  WALL, area, bounds, dropVertex, inside, mark, move, moveVertex, nameSpot, nearestEdge, openingOn, place, sharedEdges, spotFor, splitEdge, rect, span, swing, under, view, type Pt,
} from "./plan";
import { numbered } from "./model";
import type { Located, Op, Opening, Parcel, SpaceNode, flatten } from "./model";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
type Tool = "select" | "door" | "window" | "zone";
type Drag =
  | { what: "room"; iri: string; mode: "move" | number; from: Pt; start: Pt[] }
  | { what: "item"; iri: string; room: Pt[]; from: Pt; start: Pt }
  | { what: "opening"; iri: string; room: Pt[]; from: Pt; start: Pt; width: number }
  | { what: "zone"; from: Pt; to: Pt }
  | { what: "pan"; from: [number, number]; centre: Pt }
  | null;
const r2 = (v: number) => Math.round(v * 100) / 100;
const pts = (p: Pt[]) => p.map((q) => q.join(",")).join(" ");
const ZOOM = { min: 0.5, max: 12 };
const SITE = "site";
/** A level's shapes: its rooms, then the zones over them (those on the level first, a room's own on top). */
const roomsOf = (level?: SpaceNode): SpaceNode[] => {
  const kids = level?.children ?? [], rooms = kids.filter((c) => c.kind === "room");
  return [...rooms, ...kids.filter((c) => c.kind === "zone"), ...rooms.flatMap((r) => r.children.filter((z) => z.kind === "zone"))];
};

export const PlanView: React.FC<{
  all: ReturnType<typeof flatten>; parcels?: Parcel[]; t: TFn; busy: boolean; sel: string; setSel: (iri: string) => void;
  onOps: (ops: Op[]) => Promise<Record<string, string> | null>;
}> = ({ all, parcels, t, busy, sel, setSel, onOps }) => {
  const levels = all.filter((x) => x.n.kind === "level").map((x) => x.n);
  const site = all.find((x) => x.n.kind === "site")?.n;
  // the site's shapes: its buildings and outdoor areas, an area's zones after it (drawn over it)
  const onPlot = all.filter((x) => x.n.kind === "building" || x.n.kind === "outdoor").sort((a, b) => a.depth - b.depth);
  const selLevel = levels.find((l) => l.iri === sel || l.children.some((c) => c.iri === sel || c.children.some((z) => z.iri === sel)));
  const selOnPlot = (onPlot.some((x) => x.n.iri === sel) || (site && site.iri === sel && Boolean(parcels?.length))) && !selLevel;
  const [levelIri, setLevelIri] = React.useState(selOnPlot || !levels.length ? SITE : selLevel?.iri ?? levels[0]?.iri ?? "");
  const onSite = levelIri === SITE && Boolean(site);
  const level = onSite ? undefined : levels.find((l) => l.iri === levelIri) ?? levels[0];
  const rooms = onSite ? onPlot.map((x) => x.n) : roomsOf(level);
  /** What moves with a shape: a room's zones, an outdoor area's areas at any depth. */
  const zonesOf = React.useCallback((iri: string): SpaceNode[] => {
    const out: SpaceNode[] = [];
    const walk = (n: SpaceNode) => n.children.filter((c) => c.kind === "outdoor").forEach((c) => { out.push(c); walk(c); });
    const n = all.find((x) => x.n.iri === iri)?.n;
    if (n?.kind === "outdoor") walk(n);
    if (n?.kind === "room") out.push(...n.children.filter((c) => c.kind === "zone"));
    return out;
  }, [all]);
  const parentOf = (iri: string) => all.find((x) => x.n.iri === iri)?.parent ?? null;
  const [draft, setDraft] = React.useState<Record<string, Pt[]>>({});
  const [spots, setSpots] = React.useState<Record<string, Pt>>({});
  const [drag, setDrag] = React.useState<Drag>(null);
  const [hover, setHover] = React.useState("");
  const [tool, setTool] = React.useState<Tool>("select");
  const [opening, setOpening] = React.useState("");          // the selected door or window
  const [zoom, setZoom] = React.useState(1);
  const [centre, setCentre] = React.useState<Pt | null>(null);
  const [full, setFull] = React.useState(false);
  const svg = React.useRef<SVGSVGElement>(null);
  const frame = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { setDraft({}); setSpots({}); }, [all]);   // a saved tree replaces the drafts
  React.useEffect(() => { setZoom(1); setCentre(null); setOpening(""); if (levelIri === SITE) setTool("select"); }, [levelIri]);
  React.useEffect(() => {
    const on = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const shape = (n: SpaceNode): Pt[] | undefined => draft[n.iri] ?? (n.plan as Pt[] | undefined);
  const drawn = rooms.filter((r) => shape(r));
  const plots = React.useMemo(() => (onSite ? parcels ?? [] : []), [onSite, parcels]);
  const base = React.useMemo(() => view([...rooms.map((r) => (r.plan as Pt[] | undefined)).filter(Boolean) as Pt[][], ...plots.flatMap((p) => p.outlines)]), [rooms, plots]);
  const c: Pt = centre ?? [base.x + base.w / 2, base.y + base.h / 2];
  const box = { w: base.w / zoom, h: base.h / zoom, x: c[0] - base.w / zoom / 2, y: c[1] - base.h / zoom / 2 };
  const stroke = Math.max(box.w, box.h) / 300;
  const shared = React.useMemo(() => sharedEdges(drawn.map((r) => (r.kind === "zone" ? [] : shape(r)!))), [drawn, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  /** While a room is dragged, what it carries moves with it. */
  const carried = (room: SpaceNode, p: Pt): Pt => {
    if (drag?.what === "room" && drag.mode === "move" && draft[drag.iri]) {
      if (drag.iri === room.iri || zonesOf(drag.iri).some((z) => z.iri === room.iri)) {
        return [p[0] + draft[drag.iri][0][0] - drag.start[0][0], p[1] + draft[drag.iri][0][1] - drag.start[0][1]];
      }
    }
    return p;
  };
  const spotOf = (l: Located, room: SpaceNode, idx: number): { at: Pt; placed: boolean } => {
    if (spots[l.iri]) return { at: spots[l.iri], placed: true };
    if (l.at) return { at: carried(room, l.at), placed: true };
    return { at: spotFor(shape(room)!, idx), placed: false };
  };
  const openingAt = (o: Opening, room: SpaceNode): Pt | undefined => spots[o.iri] ?? (o.at ? carried(room, o.at) : undefined);

  const at = (e: { clientX: number; clientY: number }): Pt => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const capture = (e: React.PointerEvent) => (e.target as Element).setPointerCapture?.(e.pointerId);

  const downRoom = (e: React.PointerEvent, n: SpaceNode, mode: "move" | number) => {
    if (busy) return;
    e.stopPropagation();
    const p = shape(n)!;
    if (tool === "zone") { capture(e); setDrag({ what: "zone", from: at(e), to: at(e) }); return; }
    if (tool !== "select" && mode === "move") {
      // a click inside a room with the door or window tool: on its nearest wall
      const w = tool === "door" ? 0.9 : 1.2;
      onOps([{ op: "addOpening", room: n.iri, cls: tool === "door" ? "rec:Door" : "rec:Window", at: nearestEdge(at(e), p).foot.map(r2) as Pt, width: w, label: t(`sp.plan.${tool}`) }]);
      return;
    }
    if (typeof mode === "number" && e.altKey) { const next = dropVertex(p, mode); if (next !== p) onOps([{ op: "geometry", iri: n.iri, points: next }]); return; }
    setSel(n.iri); setOpening("");
    capture(e);
    setDrag({ what: "room", iri: n.iri, mode, from: at(e), start: p });
  };
  const downItem = (e: React.PointerEvent, l: Located, room: SpaceNode, start: Pt) => {
    if (busy || tool !== "select") return;
    e.stopPropagation();
    capture(e);
    setDrag({ what: "item", iri: l.iri, room: shape(room)!, from: at(e), start });
  };
  const downOpening = (e: React.PointerEvent, o: Opening, room: SpaceNode, start: Pt) => {
    if (busy) return;
    e.stopPropagation();
    setOpening(o.iri); setSel(room.iri);
    capture(e);
    setDrag({ what: "opening", iri: o.iri, room: shape(room)!, from: at(e), start, width: o.width ?? 0.9 });
  };
  const downBackground = (e: React.PointerEvent) => {
    setOpening("");
    capture(e);
    if (tool === "zone") { if (!busy) setDrag({ what: "zone", from: at(e), to: at(e) }); return; }
    setDrag({ what: "pan", from: [e.clientX, e.clientY], centre: c });
  };
  const moving = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.what === "pan") {
      const r = svg.current?.getBoundingClientRect();
      if (!r) return;
      const s = Math.max(box.w / r.width, box.h / r.height);
      setCentre([drag.centre[0] - (e.clientX - drag.from[0]) * s, drag.centre[1] - (e.clientY - drag.from[1]) * s]);
      return;
    }
    const [x, y] = at(e);
    if (drag.what === "zone") { setDrag({ ...drag, to: [x, y] }); return; }
    const dx = x - drag.from[0], dy = y - drag.from[1];
    if (drag.what === "item") {
      const next: Pt = [r2(drag.start[0] + dx), r2(drag.start[1] + dy)];
      if (inside(next, drag.room)) setSpots((s) => ({ ...s, [drag.iri]: next }));    // it stays in its room
      return;
    }
    if (drag.what === "opening") {
      const foot = nearestEdge([drag.start[0] + dx, drag.start[1] + dy], drag.room).foot;   // it slides along the walls
      setSpots((s) => ({ ...s, [drag.iri]: [r2(foot[0]), r2(foot[1])] }));
      return;
    }
    if (drag.mode === "move") {
      // a room or an area takes its drawn zones along
      const zones = zonesOf(drag.iri).filter((z) => z.plan);
      setDraft((d) => ({ ...d, [drag.iri]: move(drag.start, dx, dy), ...Object.fromEntries(zones.map((z) => [z.iri, move(z.plan as Pt[], dx, dy)])) }));
      return;
    }
    setDraft((d) => ({ ...d, [drag.iri]: moveVertex(drag.start, drag.mode as number, dx, dy) }));
  };
  /** A drawn rectangle as a zone: in the one room under it, else on the level, spanning the rooms under it. */
  const drawZone = async (box: Pt[]) => {
    const b = bounds(box);
    if (!level || b.w < 0.5 || b.h < 0.5) return;            // a click, not a rectangle
    const real = drawn.filter((r) => r.kind === "room");
    const hit = under(box, real.map((r) => shape(r)!)).map((i) => real[i]);
    const no = rooms.filter((r) => r.kind === "zone").length + 1;
    const refs = await onOps([
      { op: "add", parent: hit.length === 1 ? hit[0].iri : level.iri, cls: "rec:Zone", label: t("sp.plan.zoneName", { n: no }), ref: "zone" },
      { op: "geometry", iri: "$zone", points: box },
      ...(hit.length > 1 ? [{ op: "span", iri: "$zone", rooms: hit.map((r) => r.iri) } as Op] : []),
    ]);
    if (refs && refs.zone) { setSel(refs.zone); setTool("select"); }
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.what === "pan") return;
    if (drag.what === "zone") { drawZone(span(drag.from, drag.to)); return; }
    if (drag.what === "item" || drag.what === "opening") {
      const p = spots[drag.iri];
      if (p && (p[0] !== drag.start[0] || p[1] !== drag.start[1])) {
        onOps([drag.what === "item" ? { op: "place", iri: drag.iri, at: p } : { op: "moveOpening", iri: drag.iri, at: p }]);
      }
      return;
    }
    const next = draft[drag.iri];
    if (!next || JSON.stringify(next) === JSON.stringify(drag.start)) return;
    const ops: Op[] = [{ op: "geometry", iri: drag.iri, points: next }];
    if (drag.mode === "move") {
      const dx = next[0][0] - drag.start[0][0], dy = next[0][1] - drag.start[0][1];
      const room = rooms.find((r) => r.iri === drag.iri);
      const zones = zonesOf(drag.iri);
      for (const z of zones) if (z.plan) ops.push({ op: "geometry", iri: z.iri, points: move(z.plan as Pt[], dx, dy) });
      for (const n of [room, ...zones]) {
        for (const l of n?.located ?? []) if (l.at) ops.push({ op: "place", iri: l.iri, at: [r2(l.at[0] + dx), r2(l.at[1] + dy)] });
        for (const o of n?.openings ?? []) if (o.at) ops.push({ op: "moveOpening", iri: o.iri, at: [r2(o.at[0] + dx), r2(o.at[1] + dy)] });
      }
    }
    onOps(ops);
  };

  const zoomBy = (f: number, about?: Pt) => {
    const z = Math.max(ZOOM.min, Math.min(ZOOM.max, zoom * f));
    if (about) {
      // keep the point under the pointer where it is
      const k = zoom / z;
      setCentre([about[0] + (c[0] - about[0]) * k, about[1] + (c[1] - about[1]) * k]);
    }
    setZoom(z);
  };
  // the wheel zooms the plan, not the page (a passive React listener can't prevent that)
  React.useEffect(() => {
    const el = svg.current;
    if (!el) return undefined;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, at(e)); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else frame.current?.requestFullscreen?.().catch(() => undefined);
  };

  if (!levels.length && !site) return <p className="ov-dim">{t("sp.plan.noLevels")}</p>;
  const grid = onSite ? 5 : 1;
  /** Where an unplaced shape goes: a zone inside its drawn area, anything else beside what is drawn. */
  const placeFor = (r: SpaceNode): Pt[] => {
    const m2 = Number(r.fields["dhc:floorAreaM2"]) || undefined;
    // a zone over several drawn rooms: around them, for the corners to be moved
    const over = (r.spans ?? []).map((iri) => rooms.find((x) => x.iri === iri)).map((x) => x && shape(x)).filter(Boolean) as Pt[][];
    if (over.length) { const b = bounds(over.flat()); return rect(b.x, b.y, b.w, b.h); }
    const up = r.kind === "outdoor" || r.kind === "zone" ? parentOf(r.iri) : null;
    const host = up && (up.kind === "outdoor" || up.kind === "room") ? shape(up) : undefined;
    if (host) {
      const b = host.reduce((a, q) => ({ x: Math.min(a.x, q[0]), y: Math.min(a.y, q[1]) }), { x: Infinity, y: Infinity });
      const side = Math.max(1, Math.sqrt(m2 ?? 4));
      return [[b.x + 1, b.y + 1], [b.x + 1 + side, b.y + 1], [b.x + 1 + side, b.y + 1 + (m2 ?? 4) / side], [b.x + 1, b.y + 1 + (m2 ?? 4) / side]].map(([x, y]) => [r2(x), r2(y)] as Pt);
    }
    return place(drawn.map((x) => shape(x)!), m2 ?? (onSite ? (r.kind === "building" ? 100 : 200) : undefined));
  };
  const selZone = tool === "select" ? drawn.find((r) => r.iri === sel && r.kind === "zone") : undefined;
  const selOpening = rooms.flatMap((r) => (r.openings ?? []).map((o) => ({ o, r }))).find((x) => x.o.iri === opening);

  return (
    <div ref={frame} className={`sp-plan ${full ? "is-full" : ""} ${tool !== "select" ? `is-${tool}` : ""}`}>
      <div className="sp-bar">
        <label className="sp-field">
          <span>{t("sp.plan.level")}</span>
          <select className="inv-select" value={onSite ? SITE : level?.iri ?? ""} onChange={(e) => setLevelIri(e.target.value)}>
            {site && <option value={SITE}>{t("sp.plan.site")}</option>}
            {levels.map((l) => <option key={l.iri} value={l.iri}>{l.label}</option>)}
          </select>
        </label>
        <div className="sp-tools" role="toolbar" aria-label={t("sp.plan.tools")}>
          {(onSite ? (["select"] as const) : (["select", "door", "window", "zone"] as const)).map((k) => (
            <button key={k} type="button" className={`ov-btn ${tool === k ? "ov-btn--primary" : "ov-btn--ghost"}`} aria-pressed={tool === k}
              title={t(`sp.plan.tool.${k}`)} onClick={() => setTool(k)}>
              {k === "select" ? "↖" : k === "door" ? "◜" : k === "window" ? "▭" : "◌"} {t(`sp.plan.${k}`)}
            </button>
          ))}
        </div>
        <div className="sp-tools" role="toolbar" aria-label={t("sp.plan.zoom")}>
          <button type="button" className="ov-btn ov-btn--ghost" title={t("sp.plan.zoomOut")} aria-label={t("sp.plan.zoomOut")} onClick={() => zoomBy(1 / 1.4)}>−</button>
          <span className="ov-dim sp-zoom">{Math.round(zoom * 100)} %</span>
          <button type="button" className="ov-btn ov-btn--ghost" title={t("sp.plan.zoomIn")} aria-label={t("sp.plan.zoomIn")} onClick={() => zoomBy(1.4)}>+</button>
          <button type="button" className="ov-btn ov-btn--ghost" title={t("sp.plan.fit")} onClick={() => { setZoom(1); setCentre(null); }}>{t("sp.plan.fitShort")}</button>
          <button type="button" className="ov-btn ov-btn--ghost" title={full ? t("sp.plan.exitFull") : t("sp.plan.full")} aria-label={full ? t("sp.plan.exitFull") : t("sp.plan.full")} onClick={fullscreen}>
            {full ? "⤡" : "⤢"}
          </button>
        </div>
      </div>
      <p className="ov-dim sp-plan__help">{t(onSite ? "sp.plan.helpSite" : tool === "select" ? "sp.plan.help" : tool === "zone" ? "sp.plan.helpZone" : "sp.plan.helpOpening")}</p>
      <svg ref={svg} className="sp-plan__svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} onPointerMove={moving} onPointerUp={up} onPointerLeave={up}
        role="img" aria-label={t("sp.plan.aria", { level: onSite ? t("sp.plan.site") : level?.label ?? "" })}>
        <defs>
          <pattern id="sp-grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
            <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" className="sp-plan__grid" strokeWidth={stroke / 2} />
          </pattern>
        </defs>
        <rect x={box.x - box.w} y={box.y - box.h} width={box.w * 3} height={box.h * 3} fill="url(#sp-grid)" className="sp-plan__bg" onPointerDown={downBackground} />

        {/* the plot's parcels, under everything */}
        {plots.map((p) => (
          <g key={p.iri} className="sp-plan__parcel" pointerEvents="none">
            {p.outlines.map((o, i) => <polygon key={i} points={pts(o)} strokeWidth={stroke * 1.5} strokeDasharray={`${stroke * 9} ${stroke * 3} ${stroke * 2} ${stroke * 3}`} />)}
          </g>
        ))}

        {/* the rooms: fill, then their walls */}
        {drawn.map((r, k) => {
          const p = shape(r)!;
          const on = sel === r.iri;
          return (
            <g key={r.iri} className={`sp-plan__room ${onSite || r.kind === "zone" ? `is-${r.kind}` : ""} ${on ? "is-sel" : ""}`}>
              <polygon points={pts(p)} onPointerDown={(e) => downRoom(e, r, "move")} pointerEvents={r.kind === "zone" && tool !== "select" ? "none" : undefined} />
              {r.kind === "zone" && <polygon points={pts(p)} className="sp-plan__outline" strokeWidth={stroke * 1.5} strokeDasharray={`${stroke * 6} ${stroke * 4}`} pointerEvents="none" />}
              {onSite && <polygon points={pts(p)} className="sp-plan__outline" strokeWidth={stroke * (r.kind === "building" ? 3 : 1.5)} pointerEvents="none" />}
              {!onSite && r.kind !== "zone" && p.map((q, i) => {
                const n = p[(i + 1) % p.length];
                return <line key={i} x1={q[0]} y1={q[1]} x2={n[0]} y2={n[1]} className={`sp-plan__wall ${shared[k]?.[i] ? "is-inner" : ""}`}
                  strokeWidth={shared[k]?.[i] ? WALL.inner : WALL.outer} pointerEvents="none" />;
              })}
            </g>
          );
        })}

        {/* doors and windows, cut into the walls */}
        {drawn.map((r) => (r.openings ?? []).map((o) => {
          const q = openingAt(o, r);
          if (!q) return null;
          const g = openingOn(shape(r)!, q, o.width ?? (o.kind === "door" ? 0.9 : 1.2));
          const on = opening === o.iri;
          const cut = WALL.outer + 0.04;
          const s = o.kind === "door" ? swing(g.a, g.b, g.n) : null;
          const off = (k: number): [Pt, Pt] => [[g.a[0] + g.n[0] * k, g.a[1] + g.n[1] * k], [g.b[0] + g.n[0] * k, g.b[1] + g.n[1] * k]];
          return (
            <g key={o.iri} className={`sp-plan__opening is-${o.kind} ${on ? "is-sel" : ""}`} onPointerDown={(e) => downOpening(e, o, r, q)}>
              <line x1={g.a[0]} y1={g.a[1]} x2={g.b[0]} y2={g.b[1]} strokeWidth={cut} className="sp-plan__cut" />
              {s ? (
                <>
                  <line x1={g.a[0]} y1={g.a[1]} x2={s.leaf[0]} y2={s.leaf[1]} strokeWidth={stroke * 1.4} />
                  <polyline points={pts(s.arc)} strokeWidth={stroke * 0.8} fill="none" className="sp-plan__swing" />
                </>
              ) : (
                [-0.05, 0.05].map((k) => { const [a, b] = off(k); return <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={stroke} />; })
              )}
              <line x1={g.a[0]} y1={g.a[1]} x2={g.b[0]} y2={g.b[1]} strokeWidth={Math.max(cut, 0.4)} className="sp-plan__grab" />
              <title>{`${o.label || t(`sp.plan.${o.kind}`)} · ${g.width.toFixed(2)} m`}</title>
            </g>
          );
        }))}

        {/* names, areas and corner handles above the walls */}
        {drawn.map((r) => {
          const p = shape(r)!;
          // a room's name keeps clear of the zones over it
          const over = r.kind === "room" ? drawn.filter((z) => z.kind === "zone" && (z.spans?.includes(r.iri) || r.children.includes(z))) : [];
          const [cx, cy] = nameSpot(p, over.map((z) => shape(z)!));
          const on = sel === r.iri && tool === "select";
          return (
            <g key={r.iri} className="sp-plan__labels">
              <text x={cx} y={cy} fontSize={stroke * 11} textAnchor="middle" pointerEvents="none">{numbered(r.code, r.label)}</text>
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

        {/* the devices and points, on top so they can always be grabbed */}
        {drawn.map((r) => r.located.filter((l) => !l.on || !r.located.some((c) => c.iri === l.on)).map((l, i) => {
          const { at: q, placed } = spotOf(l, r, i);
          const rad = Math.max(0.16, stroke * 5);
          // a cabinet carries what is mounted on it (ADR 0032): their names, and how many
          const on = r.located.filter((x) => x.on === l.iri);
          return (
            <g key={l.iri} className={`sp-plan__item ${placed ? "" : "is-loose"} ${hover === l.iri ? "is-hover" : ""}`}
              onPointerDown={(e) => downItem(e, l, r, q)} onPointerEnter={() => setHover(l.iri)} onPointerLeave={() => setHover("")}>
              <circle cx={q[0]} cy={q[1]} r={rad} strokeWidth={stroke} />
              <text x={q[0]} y={q[1] + rad * 0.35} fontSize={rad} textAnchor="middle" pointerEvents="none">{mark(l.types)}</text>
              {on.length > 0 && <text x={q[0] + rad} y={q[1] - rad * 0.7} fontSize={rad * 0.7} pointerEvents="none" className="sp-plan__count">{on.length}</text>}
              {hover === l.iri && (
                <text x={q[0]} y={q[1] - rad * 1.4} fontSize={stroke * 9} textAnchor="middle" pointerEvents="none" className="sp-plan__itemname">{l.label || l.id}</text>
              )}
              <title>{`${l.label || l.id} · ${l.types[0] ?? ""}${on.length ? ` · ${on.map((x) => x.label || x.id).join(", ")}` : ""}${placed ? "" : ` · ${t("sp.plan.notPlaced")}`}`}</title>
            </g>
          );
        }))}

        {drag?.what === "zone" && <polygon points={pts(span(drag.from, drag.to))} className="sp-plan__draft" strokeWidth={stroke * 1.5} strokeDasharray={`${stroke * 6} ${stroke * 4}`} pointerEvents="none" />}
      </svg>

      {selOpening && (
        <div className="sp-plan__opening-form">
          <strong>{selOpening.o.label || t(`sp.plan.${selOpening.o.kind}`)}</strong>
          <span className="ov-dim">{t("sp.plan.inRoom", { room: selOpening.r.label })}</span>
          <label className="sp-field sp-field--row">
            <span>{t("sp.plan.width")}</span>
            <input key={selOpening.o.iri + (selOpening.o.width ?? "")} className="ov-input sp-num" type="number" min={0.3} max={6} step={0.05}
              defaultValue={selOpening.o.width ?? (selOpening.o.kind === "door" ? 0.9 : 1.2)} disabled={busy}
              onBlur={(e) => { const w = Number(e.target.value); if (w >= 0.3 && w <= 6 && w !== selOpening.o.width) onOps([{ op: "moveOpening", iri: selOpening.o.iri, width: w }]); }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          </label>
          <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy}
            onClick={() => { onOps([{ op: "removeOpening", iri: selOpening.o.iri }]); setOpening(""); }}>{t("sp.remove")}</button>
        </div>
      )}

      {selZone && !selOpening && (
        <div className="sp-plan__opening-form">
          <strong>◌ {numbered(selZone.code, t("sp.plan.zone"))}</strong>
          <label className="sp-field sp-field--row">
            <span>{t("sp.name")}</span>
            <input key={selZone.iri + selZone.label} className="ov-input" maxLength={80} defaultValue={selZone.label} disabled={busy}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== selZone.label) onOps([{ op: "rename", iri: selZone.iri, label: v }]); }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          </label>
          <span className="ov-dim">{selZone.spans?.length
            ? t("sp.plan.over", { rooms: selZone.spans.map((i) => rooms.find((r) => r.iri === i)?.label).filter(Boolean).join(", ") })
            : t("sp.plan.inRoom", { room: parentOf(selZone.iri)?.label ?? "" })}</span>
          <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy || selZone.located.length > 0}
            title={selZone.located.length ? t("sp.holdsThings", { n: selZone.located.length }) : undefined}
            onClick={async () => { await onOps([{ op: "remove", iri: selZone.iri }]); setSel(""); }}>{t("sp.remove")}</button>
        </div>
      )}

      {plots.length > 0 && (
        <div className="sp-plan__rest">
          <span className="ov-dim">{t("sp.cad.onPlan")}</span>
          {plots.map((p) => (
            <button key={p.iri} type="button" className="ov-chip" disabled={busy} title={t("sp.cad.takeOff", { name: p.label, on: p.on ?? "" })}
              onClick={() => onOps([{ op: "removeParcel", iri: p.iri }])}>{p.label}{p.m2 ? ` · ${p.m2} m²` : ""} ×</button>
          ))}
        </div>
      )}

      <div className="sp-plan__rest">
        {rooms.filter((r) => !shape(r)).map((r) => (
          <button key={r.iri} type="button" className="ov-chip" disabled={busy} title={t("sp.plan.place")}
            onClick={() => onOps([{ op: "geometry", iri: r.iri, points: placeFor(r) }])}>
            + {numbered(r.code, r.label)}{r.located.length ? ` (${r.located.length})` : ""}
          </button>
        ))}
        {sel && drawn.some((r) => r.iri === sel) && tool === "select" && !selOpening && (
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => onOps([{ op: "geometry", iri: sel, points: null }])}>{t("sp.plan.clear")}</button>
        )}
        {!rooms.length && <span className="ov-dim">{t(onSite ? "sp.plan.noPlot" : "sp.plan.noRooms")}</span>}
      </div>
    </div>
  );
};
