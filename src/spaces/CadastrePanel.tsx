/**
 * The plot from the official cadastre (darkfactory ADR 0035; homes in France):
 * a map opens around the home (its plot, else its stored address) over IGN's
 * aerial photo and can be dragged; choose the home's parcels on it, say which building each outline on them is, and put them on
 * the site plan. Core reads the coordinates; the page sends only what was chosen.
 */
import * as React from "react";
import { homeCadastre } from "../utils/spaces";
import { NEW, onMap, onParcels, photoOf, pickOf, pointAt, remember, SHOWN, targetsFor, type Found, type Target } from "./cadastre";
import { classOf, nameOf, offered, type Lang, type Rules, type SpaceNode, type Tree } from "./model";
import { area, bounds, nameSpot, type Pt } from "./plan";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
const pts = (p: Pt[]) => p.map((q) => q.join(",")).join(" ");
const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);

/** Metres from the middle of the map to its upper edge: at first, and at most (core reads 300 around). */
const START = 55, WIDEST = 300 / SHOWN;

export const CadastrePanel: React.FC<{
  homeId: string; version: string; tree: Tree; buildings: SpaceNode[]; rules: Rules | null; lang: Lang; t: TFn; busy: boolean;
  onTake: (pick: unknown) => void;
}> = ({ homeId, version, tree, buildings, rules, lang, t, busy, onTake }) => {
  const [address, setAddress] = React.useState("");
  const [parcel, setParcel] = React.useState("");
  const [found, setFound] = React.useState<Found | null>(null);
  const [known, setKnown] = React.useState<Pick<Found, "parcels" | "buildings"> | null>(null);   // also what the map has moved away from
  const [home, setHome] = React.useState<Found["place"] | null>(null);
  const [photo, setPhoto] = React.useState(true);
  const [shift, setShift] = React.useState<Pt>([0, 0]);      // how far the map is dragged, in metres
  const drag = React.useRef<{ x: number; y: number; scale: number; moved: boolean } | null>(null);
  const turn = React.useRef(0);
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [own, setOwn] = React.useState<Record<string, Target>>({});
  const [looking, setLooking] = React.useState(false);
  const [error, setError] = React.useState("");

  /** Read the map around `where`: a point, an address or a parcel; the home itself when empty. */
  const look = async (where: { at?: Pt; address?: string; parcel?: string } = {}, shown = START) => {
    const mine = ++turn.current;
    setLooking(true); setError("");
    try {
      const f = (await homeCadastre(homeId, version || null, { ...where, radius: Math.round(shown * SHOWN) })) as Found;
      if (mine !== turn.current) return;                       // a later move has overtaken it
      if (!where.at && !where.address && !where.parcel) setHome(f.place);
      setFound((old) => (where.at && old ? { ...f, place: { ...f.place, label: old.place.label, score: old.place.score }, prefixes: old.prefixes } : f));
      setKnown((k) => remember(k, f));
    } catch (e) { if (mine !== turn.current) return; setError(message(e)); }
    setShift([0, 0]); setLooking(false);
  };
  React.useEffect(() => { look(); return () => { turn.current++; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // dragging moves the map; a press that stays put is a click on a parcel
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || looking) return;
    drag.current = { x: e.clientX, y: e.clientY, scale: e.currentTarget.getScreenCTM()?.a || 1, moved: false };
  };
  const movedBy = (e: React.PointerEvent, d: { x: number; y: number; scale: number }): Pt => [(d.x - e.clientX) / d.scale, (d.y - e.clientY) / d.scale];
  const pull = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !(e.buttons & 1) || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return;
    if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
    setShift(movedBy(e, d));
  };
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (d?.moved && found) look({ at: pointAt(found.place, movedBy(e, d)) }, r);
  };
  const stop = () => { drag.current = null; setShift([0, 0]); };
  const toggle = (ref: string) => setChosen((c) => (c.includes(ref) ? c.filter((x) => x !== ref) : [...c, ref]));
  const num = (v: number) => v.toLocaleString(lang);

  const outlines = known ? onParcels(known, chosen) : [];
  const targets = targetsFor(outlines, buildings, rules, own);
  const types = offered(rules, tree, null, lang).filter((c) => classOf(rules, c.cls)?.kind === "building");
  const used = Object.values(targets).filter((x) => x && !x.startsWith(NEW));
  const r = (found?.radius ?? START * SHOWN) / SHOWN;
  const at: Pt | null = found && [found.place.lon, found.place.lat];
  const seen = (b: { id: string }) => found?.buildings.find((x) => x.id === b.id);
  const mine = (known?.parcels ?? []).filter((p) => chosen.includes(p.ref));
  const here = found?.parcels.find((p) => p.here && !p.kept && !chosen.includes(p.ref));
  const spot = home && found ? onMap(found.place, home) : null;

  return (
    <section className="sp-cad">
      <p className="ov-dim sp-note">{t("sp.cad.intro")}</p>
      {error && <p className="ov-err" role="alert">{error}</p>}

      {!found && looking && <p className="ov-dim">{t("sp.cad.loading")}</p>}

      {found && (
        <>
          <p className="sp-note">{t("sp.cad.around", { place: found.place.label })}
            {found.place.score < 0.6 && <strong> {t("sp.cad.unsure")}</strong>}
            {found.prefixes && <strong> {t("sp.cad.prefixes", { list: found.prefixes.join(", "), n: found.prefixes[1] })}</strong>}
            {found.cut && <strong> {t("sp.cad.cut")}</strong>}</p>
          <div className="sp-main">
            <div>
              <svg className={`sp-cad__map ${photo ? "is-photo" : ""}`} viewBox={`${shift[0] - r * SHOWN} ${shift[1] - r} ${2 * r * SHOWN} ${2 * r}`} role="group" aria-label={t("sp.cad.map")} aria-busy={looking}
                onPointerDown={down} onPointerMove={pull} onPointerUp={up} onPointerCancel={stop}
                onClickCapture={(e) => { if (drag.current?.moved) e.stopPropagation(); drag.current = null; }}>
                {photo && <image href={photoOf(found.place, found.radius)} x={-found.radius} y={-found.radius} width={2 * found.radius} height={2 * found.radius} />}
                {found.parcels.map((p) => (
                  <g key={p.ref} className={`sp-cad__parcel ${chosen.includes(p.ref) ? "is-on" : ""} ${p.kept ? "is-kept" : ""}`} role="button" tabIndex={0}
                    aria-pressed={chosen.includes(p.ref)} aria-label={`${p.name}, ${p.m2} m²`} onClick={() => toggle(p.ref)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(p.ref); } }}>
                    {p.outlines.map((o, i) => <polygon key={i} points={pts(o)} />)}
                    <title>{`${p.name} · ${num(p.m2)} m²${p.kept ? ` · ${t("sp.cad.kept")}` : ""}`}</title>
                  </g>
                ))}
                {found.buildings.map((b) => <polygon key={b.id} points={pts(b.outline)} className={`sp-cad__building ${outlines.some((x) => x.id === b.id) ? "is-on" : ""}`} />)}
                {found.parcels.map((p) => {
                  const o = p.outlines.reduce((a, b) => (area(b) > area(a) ? b : a));
                  if (bounds(o).w < r / 6 && !chosen.includes(p.ref)) return null;          // too small for its name: the tooltip has it
                  const [x, y] = nameSpot(o, []);
                  return <text key={p.ref} x={x} y={y} fontSize={r / 22}>{p.name}</text>;
                })}
                {outlines.map((b, i) => { const o = seen(b); if (!o) return null; const [x, y] = nameSpot(o.outline, []); return <text key={b.id} x={x} y={y} fontSize={r / 18} className="is-no">{i + 1}</text>; })}
                {spot && <circle cx={spot[0]} cy={spot[1]} r={r / 50} className="sp-cad__here" />}
              </svg>
              <div className="sp-bar">
                <button type="button" className="ov-btn ov-btn--ghost" disabled={looking || r <= 40} onClick={() => look({ at: at! }, Math.max(30, r / 2))}>{t("sp.cad.closer")}</button>
                <button type="button" className="ov-btn ov-btn--ghost" disabled={looking || r >= WIDEST} onClick={() => look({ at: at! }, Math.min(WIDEST, r * 2))}>{t("sp.cad.wider")}</button>
                <button type="button" className="ov-btn ov-btn--ghost" disabled={looking} onClick={() => look()}>{t("sp.cad.home")}</button>
                <label className="sp-cad__photo"><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /> {t("sp.cad.photo")}</label>
                <span className="ov-dim sp-note">{t("sp.cad.source", { credit: found.credit + (photo ? " · BD ORTHO, IGN" : "") })}</span>
              </div>
            </div>
            <aside className="sp-form">
              <h3>{t("sp.cad.yours")}</h3>
              {!chosen.length && <p className="ov-dim">{t("sp.cad.choose")}</p>}
              <div className="sp-chips">
                {here && <button type="button" className="ov-chip" onClick={() => toggle(here.ref)}>+ {here.name} · {num(here.m2)} m² ({t("sp.cad.atAddress")})</button>}
                {mine.map((p) => (
                  <button key={p.ref} type="button" className="ov-chip is-on" onClick={() => toggle(p.ref)}>{p.name} · {num(p.m2)} m² ×</button>
                ))}
              </div>
              {outlines.length > 0 && <p className="ov-dim sp-note">{t("sp.cad.which")}</p>}
              {outlines.map((b, i) => (
                <label key={b.id} className="sp-field">
                  <span>{i + 1} · {num(b.m2)} m²{b.light ? ` · ${t("sp.cad.light")}` : ""}</span>
                  <select className="inv-select" value={targets[b.id]} disabled={busy} onChange={(e) => setOwn({ ...own, [b.id]: e.target.value })}>
                    <option value="">{t("sp.cad.leave")}</option>
                    {buildings.length > 0 && (
                      <optgroup label={t("sp.cad.existing")}>
                        {buildings.map((x) => (
                          <option key={x.iri} value={x.iri} disabled={used.includes(x.iri) && targets[b.id] !== x.iri}>
                            {x.label || nameOf(rules, x.cls, lang)}{x.plan ? ` (${t("sp.cad.replaces")})` : ""}</option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label={t("sp.cad.new")}>{types.map((c) => <option key={c.cls} value={NEW + c.cls}>{c.name}</option>)}</optgroup>
                  </select>
                </label>
              ))}
              <button type="button" className="ov-btn ov-btn--primary" disabled={busy || looking || !chosen.length}
                onClick={() => onTake(pickOf(chosen, targets, (cls) => nameOf(rules, cls, lang)))}>{t("sp.cad.take")}</button>
            </aside>
          </div>
        </>
      )}
      <details className="sp-cad__else">
        <summary>{t("sp.cad.else")}</summary>
        <form className="sp-bar" onSubmit={(e) => { e.preventDefault(); look({ address, parcel }); }}>
          <label className="sp-field sp-cad__address"><span>{t("sp.cad.address")}</span>
            <input className="ov-input" value={address} maxLength={200} placeholder={t("sp.cad.own")} onChange={(e) => setAddress(e.target.value)} /></label>
          <label className="sp-field"><span>{t("sp.cad.parcel")}</span>
            <input className="ov-input" value={parcel} maxLength={12} placeholder="AB 123" onChange={(e) => setParcel(e.target.value)} /></label>
          <button type="submit" className="ov-btn ov-btn--primary" disabled={looking || busy || !(address.trim() || parcel.trim())}>{looking ? t("sp.cad.looking") : t("sp.cad.look")}</button>
        </form>
      </details>
    </section>
  );
};
