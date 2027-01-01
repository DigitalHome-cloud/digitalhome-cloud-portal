/**
 * The single-line diagram (/diagram, darkfactory ADR 0030): every board of a
 * configuration on its own sheet, in a D-LAB-5 frame (A4 when it fits at
 * 1:1, else A3, else A3 scaled down) or a frame the person designed on
 * Labels. Printed by the browser at the frame's paper size, or downloaded as
 * SVG or DXF. Read only: the board is changed on /boards and /circuits.
 */
import * as React from "react";
import { Link } from "gatsby";
// @ts-ignore — plain JS helpers
import { configurations } from "../utils/homeConfig";
import { startWith } from "../utils/sources";
// @ts-ignore
import { homeBoards } from "../utils/boards";
import { useT } from "../labels/i18n";
import { readLabels } from "../labels/labelQueue";
import type { Design } from "../labels/LabelDesign";
import type { Loaded } from "../circuits/model";
import { sheets as makeSheets, type Sheet } from "./sheet";
import { captionsOf, filled, paperOf, pickFrame, placement, scaleText, seedFrame, type FieldKey, type Frame } from "./frame";
import { flatten, toDxf } from "./dxf";
import { SheetSvg } from "./SheetSvg";

interface Here { homeId: string }
interface Source { id: string; name: string; option: boolean; scenario?: boolean; version?: string }
const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const NORMS: Record<string, string> = { FR: "NF C 15-100", BE: "RGIE", DE: "DIN 18015 · DIN VDE 0100" };

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const safe = (s: string) => s.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "") || "sheet";

export const DiagramApp: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [data, setData] = React.useState<Loaded | null>(null);
  const [saved, setSaved] = React.useState<Frame[]>([]);
  const [frameId, setFrameId] = React.useState("auto");
  const [checkedBy, setCheckedBy] = React.useState("");
  const [revision, setRevision] = React.useState("A");
  const [error, setError] = React.useState("");
  const svgs = React.useRef<Map<string, SVGSVGElement>>(new Map());

  React.useEffect(() => {
    if (!homeId) return;
    setSources(null); setData(null); setError("");
    (async () => {
      const c = (await configurations(homeId)) as { live?: string; versions?: Array<{ id: string; version?: string }>; options?: Array<{ id: string; label?: string; status?: string; scenario?: unknown }> };
      const list: Source[] = [];
      if (c?.live) { const v = c.versions?.find((x) => x.id === c.live)?.version ?? ""; list.push({ id: c.live, name: t("bd.live", { v }), option: false, version: v }); }
      for (const o of c?.options ?? []) if (o.status === "open") list.push({ id: o.id, name: t("bd.option", { name: o.label || o.id }), option: true, scenario: !!o.scenario });
      setSources(list);
      setSource(startWith(list));
    })().catch((e) => { setError(message(e)); setSources([]); });
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setData(null);
    homeBoards(homeId, source, { types: true, lang }).then((r: Loaded) => { if (live) setData(r); }).catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, source, lang]);

  React.useEffect(() => {
    readLabels<Design[]>("designs").then((ds) => setSaved(ds.filter((d) => d.kind === "frame") as Frame[])).catch(() => setSaved([]));
  }, []);

  const cap = captionsOf(t);
  const seeded = React.useMemo(() => [seedFrame("A4", cap), seedFrame("A3", cap)].map((f) => ({ ...f, id: `seed-${f.name}` })), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames: Frame[] = [...saved, ...seeded];
  const auto = saved.length ? saved : seeded;

  const sheets: Sheet[] = React.useMemo(() => (data
    ? makeSheets({ boards: data.boards, circuits: data.circuits, rcds: data.rcds, functions: data.types?.functions },
      { supply: t("dg.supply"), from: t("dg.from"), sheet: t("dg.sheet"), points: t("dg.points"), circuit: t("dg.circuitNo") })
    : []), [data, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const src = sources?.find((s) => s.id === source);
  const date = new Date().toLocaleDateString(lang === "en" ? "en-GB" : lang);
  const laid = sheets.map((s) => {
    const frame = frameId === "auto" ? pickFrame(auto, s) : frames.find((f) => (f.id ?? f.name) === frameId) ?? pickFrame(auto, s);
    const place = placement(frame, s);
    const values: Partial<Record<FieldKey, string>> = {
      title: `${t("dg.title")} — ${s.board.label}`, board: s.board.label, project: smartHomeId, smartHomeId,
      date, scale: scaleText(place.k), author: "DigitalHome.Cloud", checkedBy: checkedBy || "—", revision: revision || "—",
      page: `${s.page}/${sheets.length}`, format: paperOf(frame), norm: NORMS[data?.country ?? ""] ?? "",
    };
    return { s, frame, place, els: filled(frame, values) };
  });

  /** A sheet's SVG at its paper size (without the screen's 100 % width). */
  const markup = (id: string) => {
    const el = svgs.current.get(id);
    if (!el) return "";
    const c = el.cloneNode(true) as SVGSVGElement;
    c.removeAttribute("style");
    return c.outerHTML;
  };
  const svgText = (id: string) => `<?xml version="1.0" encoding="UTF-8"?>\n${markup(id)}`;
  const base = (s: Sheet) => safe(`${smartHomeId || homeId}-${s.board.id}`);
  /** Print in a window of its own: each sheet on its own page, at its frame's paper size. */
  const print = (only?: string) => {
    const pick = laid.filter((x) => !only || x.s.board.id === only);
    const w = window.open("", "_blank");
    if (!w) { setError(t("dg.popup")); return; }
    const pages = pick.map((x) => `<section style="page:p${x.frame.w}x${x.frame.h};width:${x.frame.w}mm;height:${x.frame.h}mm">${markup(x.s.board.id)}</section>`).join("");
    const sizes = [...new Set(pick.map((x) => `${x.frame.w}x${x.frame.h}`))].map((k) => { const [fw, fh] = k.split("x"); return `@page p${k}{size:${fw}mm ${fh}mm;margin:0}`; }).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${t("dg.title")} ${smartHomeId}</title><style>${sizes}html,body{margin:0;background:#fff}section{break-after:page;overflow:hidden}section:last-child{break-after:auto}svg{display:block}</style></head><body>${pages}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  if (!homeId) return <p className="ov-dim">{t("bd.noHome")}</p>;
  return (
    <div className="dg">
      <div className="dg-bar">
        <label className="dg-field">{t("bd.source")}
          <select className="inv-select" value={source} onChange={(e) => setSource(e.target.value)} disabled={!sources?.length}>
            {(sources ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="dg-field">{t("dg.frame")}
          <select className="inv-select" value={frameId} onChange={(e) => setFrameId(e.target.value)}>
            <option value="auto">{t("dg.frame.auto")}</option>
            {frames.map((f) => <option key={f.id ?? f.name} value={f.id ?? f.name}>{f.name} · {paperOf(f)}</option>)}
          </select>
        </label>
        <label className="dg-field">{t("dg.cap.checked")}
          <input className="ov-input" value={checkedBy} maxLength={40} onChange={(e) => setCheckedBy(e.target.value)} />
        </label>
        <label className="dg-field dg-field--short">{t("dg.cap.revision")}
          <input className="ov-input" value={revision} maxLength={6} onChange={(e) => setRevision(e.target.value)} />
        </label>
        <button type="button" className="ov-btn ov-btn--primary" disabled={!laid.length} onClick={() => print()}>{t("dg.printAll", { n: laid.length })}</button>
      </div>
      <p className="ov-dim">{t("dg.frames")} <Link to="/labels/">{t("dg.frames.link")}</Link></p>
      {error && <p className="ov-err" role="alert">{error}</p>}
      {sources && !sources.length && <p className="ov-dim">{t("dg.noConfig")}</p>}
      {!data && source && !error && <p className="ov-dim">…</p>}
      {data && !sheets.length && <p className="ov-dim">{t("dg.noBoards")} <Link to="/boards/">{t("dg.toBoards")}</Link></p>}
      {laid.map(({ s, frame, place, els }) => (
        <figure key={s.board.id} className="dg-sheet">
          <figcaption className="dg-sheet__head">
            <strong>{t("dg.sheet")} {s.page}: {s.board.label}</strong>
            <span className="ov-dim">{frame.name} · {paperOf(frame)} · {scaleText(place.k)}</span>
            <span className="dg-sheet__actions">
              <button type="button" className="lbl-linkbutton" onClick={() => print(s.board.id)}>{t("dg.print")}</button>
              <button type="button" className="lbl-linkbutton" onClick={() => download(`${base(s)}.svg`, "image/svg+xml", svgText(s.board.id))}>SVG</button>
              <button type="button" className="lbl-linkbutton" onClick={() => download(`${base(s)}.dxf`, "application/dxf", toDxf(flatten(els, s, place), frame.h))}>DXF</button>
            </span>
          </figcaption>
          <div className="dg-sheet__paper">
            <SheetSvg ref={(el) => { if (el) svgs.current.set(s.board.id, el); else svgs.current.delete(s.board.id); }}
              frame={{ w: frame.w, h: frame.h, els }} sheet={s} place={place} style={{ width: "100%", height: "auto" }} />
          </div>
        </figure>
      ))}
      {src && data && <p className="ov-dim">{t("dg.readOnly")} <Link to="/circuits/">{t("dg.toCircuits")}</Link></p>}
    </div>
  );
};
