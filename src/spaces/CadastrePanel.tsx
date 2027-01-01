/**
 * The plot from the official cadastre (darkfactory ADR 0035; homes in France):
 * search around the home's address or a parcel, choose the home's parcels on
 * a small map, say which building each outline on them is, and put them on
 * the site plan. Core reads the coordinates; the page sends only what was chosen.
 */
import * as React from "react";
import { homeCadastre } from "../utils/spaces";
import { NEW, onParcels, pickOf, targetsFor, type Found, type Target } from "./cadastre";
import { classOf, nameOf, offered, type Lang, type Rules, type SpaceNode, type Tree } from "./model";
import { area, bounds, nameSpot, type Pt } from "./plan";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
const pts = (p: Pt[]) => p.map((q) => q.join(",")).join(" ");
const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);

export const CadastrePanel: React.FC<{
  homeId: string; version: string; tree: Tree; buildings: SpaceNode[]; rules: Rules | null; lang: Lang; t: TFn; busy: boolean;
  onTake: (pick: unknown) => void;
}> = ({ homeId, version, tree, buildings, rules, lang, t, busy, onTake }) => {
  const [address, setAddress] = React.useState("");
  const [parcel, setParcel] = React.useState("");
  const [found, setFound] = React.useState<Found | null>(null);
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [own, setOwn] = React.useState<Record<string, Target>>({});
  const [looking, setLooking] = React.useState(false);
  const [error, setError] = React.useState("");

  const look = async (radius = 75) => {
    setLooking(true); setError("");
    try {
      const f = (await homeCadastre(homeId, version || null, { address, parcel, radius })) as Found;
      setFound(f);
      setChosen((c) => c.filter((r) => f.parcels.some((p) => p.ref === r)));
    } catch (e) { setError(message(e)); }
    setLooking(false);
  };
  const toggle = (ref: string) => setChosen((c) => (c.includes(ref) ? c.filter((x) => x !== ref) : [...c, ref]));
  const num = (v: number) => v.toLocaleString(lang);

  const outlines = found ? onParcels(found, chosen) : [];
  const targets = targetsFor(outlines, buildings, rules, own);
  const types = offered(rules, tree, null, lang).filter((c) => classOf(rules, c.cls)?.kind === "building");
  const used = Object.values(targets).filter((x) => x && !x.startsWith(NEW));
  const r = found?.radius ?? 75;

  return (
    <section className="sp-cad">
      <p className="ov-dim sp-note">{t("sp.cad.intro")}</p>
      <form className="sp-bar" onSubmit={(e) => { e.preventDefault(); look(); }}>
        <label className="sp-field sp-cad__address"><span>{t("sp.cad.address")}</span>
          <input className="ov-input" value={address} maxLength={200} placeholder={t("sp.cad.own")} onChange={(e) => setAddress(e.target.value)} /></label>
        <label className="sp-field"><span>{t("sp.cad.parcel")}</span>
          <input className="ov-input" value={parcel} maxLength={12} placeholder="AB 123" onChange={(e) => setParcel(e.target.value)} /></label>
        <button type="submit" className="ov-btn ov-btn--primary" disabled={looking || busy}>{looking ? t("sp.cad.looking") : t("sp.cad.look")}</button>
      </form>
      {error && <p className="ov-err" role="alert">{error}</p>}

      {found && (
        <>
          <p className="sp-note">{t("sp.cad.around", { place: found.place.label, m: found.radius })}
            {found.place.score < 0.6 && <strong> {t("sp.cad.unsure")}</strong>}
            {found.prefixes && <strong> {t("sp.cad.prefixes", { list: found.prefixes.join(", "), n: found.prefixes[1] })}</strong>}
            {found.cut && <strong> {t("sp.cad.cut")}</strong>}</p>
          <div className="sp-main">
            <div>
              <svg className="sp-cad__map" viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`} role="group" aria-label={t("sp.cad.map")}>
                {found.parcels.map((p) => (
                  <g key={p.ref} className={`sp-cad__parcel ${chosen.includes(p.ref) ? "is-on" : ""} ${p.kept ? "is-kept" : ""}`} role="button" tabIndex={0}
                    aria-pressed={chosen.includes(p.ref)} aria-label={`${p.name}, ${p.m2} m²`} onClick={() => toggle(p.ref)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(p.ref); } }}>
                    {p.outlines.map((o, i) => <polygon key={i} points={pts(o)} />)}
                    <title>{`${p.name} · ${num(p.m2)} m²${p.kept ? ` · ${t("sp.cad.kept")}` : ""}`}</title>
                  </g>
                ))}
                {found.buildings.map((b) => <polygon key={b.id} points={pts(b.outline)} className={`sp-cad__building ${outlines.includes(b) ? "is-on" : ""}`} />)}
                {found.parcels.map((p) => {
                  const o = p.outlines.reduce((a, b) => (area(b) > area(a) ? b : a));
                  if (bounds(o).w < r / 6 && !chosen.includes(p.ref)) return null;          // too small for its name: the tooltip has it
                  const [x, y] = nameSpot(o, []);
                  return <text key={p.ref} x={x} y={y} fontSize={r / 22}>{p.name}</text>;
                })}
                {outlines.map((b, i) => { const [x, y] = nameSpot(b.outline, []); return <text key={b.id} x={x} y={y} fontSize={r / 18} className="is-no">{i + 1}</text>; })}
                <circle r={r / 60} className="sp-cad__here" />
              </svg>
              <div className="sp-bar">
                <button type="button" className="ov-btn ov-btn--ghost" disabled={looking || r <= 40} onClick={() => look(Math.max(30, Math.round(r / 2)))}>{t("sp.cad.closer")}</button>
                <button type="button" className="ov-btn ov-btn--ghost" disabled={looking || r >= 300} onClick={() => look(Math.min(300, r * 2))}>{t("sp.cad.wider")}</button>
                <span className="ov-dim sp-note">{t("sp.cad.source", { credit: found.credit })}</span>
              </div>
            </div>
            <aside className="sp-form">
              <h3>{t("sp.cad.yours")}</h3>
              {!chosen.length && <p className="ov-dim">{t("sp.cad.choose")}</p>}
              <div className="sp-chips">
                {found.parcels.filter((p) => chosen.includes(p.ref)).map((p) => (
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
    </section>
  );
};
