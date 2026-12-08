/**
 * Board labels (darkfactory ADR 0024): built here from the active home's
 * configuration, as the pro edge built them. Pick the configuration (the live
 * one or an option), the kind and the sizes; the preview shows what will
 * print; "Make the labels" writes them as designs into the home's folder for
 * that kind (replacing what was made there before), and "Queue all" puts
 * them in the one print queue. A label is then the designer's to change.
 */
import * as React from "react";
import { configurations, graphText } from "../utils/homeConfig";
import { mintTags } from "../utils/survey";
import { DesignSvg, type Design } from "./LabelDesign";
import { changeLabels, enqueueDesigns, readLabels } from "./labelQueue";
import { useT } from "./i18n";
import {
  cleanSettings, DEFAULTS, designsFor, readDesign, warnings, blankDesign,
  type Design as Model, type Kind, type LabelDesign, type Settings, type Supply,
} from "./board";

interface Here { homeId: string; orgId: string; role?: string }
interface Folder { id: string; name: string; homeId?: string; kind?: "board" }
interface Version { id: string; version?: string; status?: string; kind?: string }
interface Option { id: string; label?: string; status?: string }

const KINDS: Kind[] = ["board", "qr", "tag", "cable", "blank"];
/** The kind's folder, one per home: made again replaces it. */
const FOLDER_KIND: Record<Kind, string> = { board: "strips", qr: "QR", tag: "tags", cable: "cables", blank: "blank tags" };
/** Lets the designer read its folders again after labels were made here. */
export const FOLDERS_CHANGED = "dhc-labels-folders";

const storeKey = (homeId: string) => `dhc-board-labels:${homeId}`;
function readSettings(homeId: string): Partial<Settings> {
  try { return JSON.parse(window.localStorage.getItem(storeKey(homeId)) ?? "{}"); } catch { return {}; }
}
function keepSettings(homeId: string, s: Settings) {
  try { window.localStorage.setItem(storeKey(homeId), JSON.stringify(s)); } catch { /* the defaults next time */ }
}
const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);

export const BoardLabels: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t } = useT();
  const homeId = home?.homeId ?? "";
  const [sources, setSources] = React.useState<Array<{ id: string; name: string }> | null>(null);
  const [source, setSource] = React.useState("");
  const [ttl, setTtl] = React.useState<string | null>(null);
  const [s, setS] = React.useState<Settings>(DEFAULTS);
  const [blanks, setBlanks] = React.useState(12);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");
  const [made, setMade] = React.useState<{ folderId: string; ids: string[] } | null>(null);

  // the home's configurations: the live one first, then the open options
  React.useEffect(() => {
    if (!homeId) return;
    let live = true;
    setSources(null); setTtl(null); setMade(null);
    try { setS(cleanSettings(readSettings(homeId))); } catch { setS(DEFAULTS); }
    configurations(homeId).then((c: { live?: string; versions?: Version[]; options?: Option[] }) => {
      if (!live) return;
      const list: Array<{ id: string; name: string }> = [];
      if (c?.live) list.push({ id: c.live, name: t("bl.live", { v: c.versions?.find((v) => v.id === c.live)?.version ?? "" }) });
      for (const o of c?.options ?? []) if (o.status !== "promoted") list.push({ id: o.id, name: t("bl.option", { name: o.label || o.id }) });
      setSources(list);
      setSource(list[0]?.id ?? "");
    }).catch((e) => live && (setError(message(e)), setSources([])));
    return () => { live = false; };
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setTtl(null);
    graphText(homeId, source).then((x: string) => live && setTtl(x)).catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, source]);

  const [model, readError] = React.useMemo((): [Model | null, string] => {
    if (!ttl) return [null, ""];
    try { return [readDesign(ttl, s.supply as Supply | ""), ""]; } catch (e) { return [null, message(e)]; }
  }, [ttl, s.supply]);
  const cards = React.useMemo(() => (homeId && typeof window !== "undefined" ? { site: `${window.location.origin}/`, homeId } : null), [homeId]);
  const preview: LabelDesign[] = React.useMemo(() => {
    if (!model || s.kind === "blank") return [];
    try { return designsFor(model, s, cards); } catch { return []; }
  }, [model, s, cards]);
  const warn = React.useMemo(() => (model && (s.kind === "board" || s.kind === "qr") ? warnings(model, s) : []), [model, s]);

  const set = (patch: Partial<Settings>) => {
    setMade(null);
    try {
      const next = cleanSettings({ ...s, ...patch });
      if (homeId) keepSettings(homeId, next);
      setS(next); setError("");
    } catch (e) { setError(message(e)); }
  };

  const folderFor = async (kind: Kind): Promise<string> => {
    const name = `${smartHomeId || homeId} · ${FOLDER_KIND[kind]}`.slice(0, 80);
    const fs = await readLabels<Folder[]>("folders");
    const have = fs.find((f) => f.homeId === homeId && f.kind === "board" && f.name === name);
    if (have) return have.id;
    return (await changeLabels<Folder>("saveFolder", { name, homeId, kind: "board" })).id;
  };

  const make = async () => {
    setBusy("make"); setError(""); setMade(null);
    try {
      const folderId = await folderFor(s.kind);
      let ids: string[];
      if (s.kind === "blank") {
        // blank tags are added, numbered on from those already in the folder
        const have = await readLabels<Design[]>("designs", { folderId });
        const tags: string[] = await mintTags(homeId, blanks);
        ids = [];
        for (const [k, tagId] of tags.entries()) {
          const d = blankDesign(tagId, have.length + k + 1, cards!, s.tag_mm);
          ids.push((await changeLabels<{ id: string }>("saveDesign", { folderId, ...d })).id);
        }
      } else {
        if (preview.length > 200) throw new Error(t("bl.tooMany", { n: preview.length }));
        ids = (await changeLabels<{ ids: string[] }>("replaceDesigns", { folderId, designs: preview })).ids;
      }
      setMade({ folderId, ids });
      window.dispatchEvent(new Event(FOLDERS_CHANGED));
    } catch (e) { setError(message(e)); }
    setBusy("");
  };
  const queueAll = async () => {
    if (!made) return;
    setBusy("queue"); setError("");
    try { await enqueueDesigns(made.ids.map((designId) => ({ designId }))); setMade(null); } catch (e) { setError(message(e)); }
    setBusy("");
  };

  if (!home) return <section className="lbl-board"><h2>{t("bl.title")}</h2><p className="ov-dim">{t("bl.noHome")}</p></section>;
  const num = (k: keyof Settings, lo: number, hi: number, step = 0.5) => (
    <label className="lbl-board__field">
      <span>{t(`bl.f.${k}`)}</span>
      <input className="ov-input lbl-num" type="number" min={lo} max={hi} step={step} value={s[k] as number}
        onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<Settings>)} />
    </label>
  );
  const box = (k: "show_symbol" | "show_phase" | "show_number") => (
    <label className="lbl-board__check"><input type="checkbox" checked={s[k]} onChange={(e) => set({ [k]: e.target.checked })} /> {t(`bl.f.${k}`)}</label>
  );

  return (
    <section className="lbl-board">
      <h2>{t("bl.title")}</h2>
      <p className="ov-dim">{t("bl.intro")}</p>
      {sources === null ? <p className="ov-dim">…</p> : !sources.length ? <p className="ov-dim">{t("bl.noConfig")}</p> : (
        <>
          <div className="lbl-board__bar">
            <label className="lbl-board__field">
              <span>{t("bl.source")}</span>
              <select className="inv-select" value={source} onChange={(e) => { setSource(e.target.value); setMade(null); }}>
                {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <div className="lbl-board__kinds" role="tablist">
              {KINDS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={s.kind === k}
                  className={`ov-btn ${s.kind === k ? "ov-btn--primary" : "ov-btn--ghost"}`} onClick={() => set({ kind: k })}>
                  {t(`bl.kind.${k}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="lbl-board__bar">
            {s.kind === "board" && <>{num("module_mm", 9, 27)}{num("strip_h", 10, 60, 1)}{num("font_pt", 5, 14)}</>}
            {s.kind === "cable" && <>{num("cable_h", 9, 40, 1)}{num("cable_d", 0, 40)}{num("font_pt", 5, 14)}</>}
            {(s.kind === "tag" || s.kind === "blank") && num("tag_mm", 12, 30, 1)}
            {s.kind === "blank" && (
              <label className="lbl-board__field">
                <span>{t("bl.f.count")}</span>
                <input className="ov-input lbl-num" type="number" min={1} max={200} value={blanks}
                  onChange={(e) => setBlanks(Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))))} />
              </label>
            )}
            {(s.kind === "board" || s.kind === "cable") && <>{box("show_symbol")}{box("show_phase")}</>}
            {s.kind === "board" && box("show_number")}
            {s.kind !== "blank" && s.kind !== "tag" && s.kind !== "qr" && (
              <label className="lbl-board__field">
                <span>{t("bl.f.supply")}</span>
                <select className="inv-select" value={s.supply} onChange={(e) => set({ supply: e.target.value as Supply | "" })}>
                  <option value="">{t("bl.supply.guess", { s: model?.supply ?? "" })}</option>
                  {(["1N~230V", "3N~400V", "3~230V"] as const).map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </label>
            )}
          </div>

          {ttl === null ? <p className="ov-dim">…</p> : model && !model.boards.length ? <p className="ov-dim">{t("bl.noBoard")}</p> : null}
          {warn.length > 0 && (
            <details className="lbl-board__warn">
              <summary>{t("bl.warnings", { n: warn.length })}</summary>
              <ul>{warn.map((w, i) => <li key={i}><strong>{w.title}</strong>: {t(`bl.w.${w.code}`, { defaultValue: w.text })}</li>)}</ul>
            </details>
          )}

          <div className="lbl-board__actions">
            <button type="button" className="ov-btn ov-btn--primary" disabled={!!busy || (s.kind !== "blank" && !preview.length)} onClick={make}>
              {busy === "make" ? "…" : s.kind === "blank" ? t("bl.mint", { n: blanks }) : t("bl.make", { n: preview.length })}
            </button>
            {made && (
              <button type="button" className="ov-btn ov-btn--ghost" disabled={!!busy} onClick={queueAll}>
                {busy === "queue" ? "…" : t("bl.queue", { n: made.ids.length })}
              </button>
            )}
            {made && <span className="ov-dim">{t("bl.made", { n: made.ids.length })}</span>}
          </div>
          {(error || readError) && <p className="ov-err">{error || readError}</p>}

          {preview.length > 0 && (
            <div className="lbl-board__preview">
              {preview.slice(0, 60).map((d, i) => (
                <figure key={i} title={d.name}>
                  <DesignSvg d={d} outline style={{ maxWidth: "100%", height: "auto" }} />
                  <figcaption className="ov-dim">{d.name}</figcaption>
                </figure>
              ))}
              {preview.length > 60 && <p className="ov-dim">{t("bl.more", { n: preview.length - 60 })}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
};
