/**
 * The circuit designer (/circuits): a simplified block editor, not Blockly.
 * Columns read board → RCD → circuit → what hangs on it. On the left, the
 * devices of the configuration that hang on no circuit yet, room by room (a
 * walk's baseline arrives here), and new generic parts from the function
 * vocabulary with their symbols. A block is dragged — or, on a phone, tapped
 * and then its target tapped — onto a circuit; a circuit onto another RCD.
 * Targets show whether the thing fits the circuit's type; feeds and full
 * RCDs refuse. Every drop is a board op into a planning option, as on
 * /boards, and the norm's and DHC's findings come back with it.
 */
import * as React from "react";
import { Link } from "gatsby";
// @ts-ignore — plain JS helpers
import { configurations } from "../utils/homeConfig";
// @ts-ignore
import { changeHomeBoards, homeBoards } from "../utils/boards";
// @ts-ignore
import { homeSpaces } from "../utils/spaces";
import { useT } from "../labels/i18n";
import { flatten, type Tree } from "../spaces/model";
import { Sym } from "../capture/Sym";
import { fnLabel, symbolOf } from "../capture/model";
import {
  CIRCUIT_DEFAULTS, columns, dropOps, findingsOf, fit, heldFunctions, isFeed, loose, palette, refusal, wantedType,
  type Circuit, type Held, type Loaded, type Op, type Target,
} from "./model";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
interface Here { homeId: string }
interface Source { id: string; name: string; option: boolean }

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const DND = "application/x-dhc-block";

export const CircuitsApp: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [data, setData] = React.useState<Loaded | null>(null);
  const [types, setTypes] = React.useState<Loaded["types"] | null>(null);
  const [rooms, setRooms] = React.useState<Array<{ id: string; label: string; floor: string }>>([]);
  const [room, setRoom] = React.useState("");
  const [held, setHeld] = React.useState<Held | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [problems, setProblems] = React.useState<string[]>([]);
  const [saved, setSaved] = React.useState("");
  const [adding, setAdding] = React.useState("");
  const [removing, setRemoving] = React.useState("");

  const loadSources = React.useCallback(async (pick?: string) => {
    const c = (await configurations(homeId)) as { live?: string; versions?: Array<{ id: string; version?: string }>; options?: Array<{ id: string; label?: string; status?: string }> };
    const list: Source[] = [];
    if (c?.live) list.push({ id: c.live, name: t("bd.live", { v: c.versions?.find((v) => v.id === c.live)?.version ?? "" }), option: false });
    for (const o of c?.options ?? []) if (o.status === "open") list.push({ id: o.id, name: t("bd.option", { name: o.label || o.id }), option: true });
    setSources(list);
    setSource(pick ?? [...list].reverse().find((x) => x.option)?.id ?? list[0]?.id ?? "");
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId) return;
    setSources(null); setData(null); setHeld(null); setError(""); setProblems([]); setSaved("");
    loadSources().catch((e) => { setError(message(e)); setSources([]); });
  }, [homeId, loadSources]);

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setData(null); setProblems([]); setHeld(null);
    homeBoards(homeId, source, { types: !types, lang }).then((r: Loaded) => {
      if (!live) return;
      if (r.types) setTypes(r.types);
      setData(r);
    }).catch((e: unknown) => live && setError(message(e)));
    homeSpaces(homeId, source).then((r: { tree: Tree }) => {
      if (live) setRooms(flatten(r.tree).filter((x) => x.n.kind === "room").map((x) => ({ id: x.n.id, label: x.n.label, floor: x.parent?.kind === "level" ? x.parent.label : "" })));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [homeId, source, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setHeld(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const editable = data?.kind === "option";
  const d: Loaded | null = data ? { ...data, types: types ?? data.types } : null;
  const fns = d?.types?.functions ?? [];

  /** Send ops: into the open option, or into a new one made from the live configuration. */
  const apply = async (ops: Op[]): Promise<boolean> => {
    if (!data || !ops.length) return false;
    setBusy(true); setError(""); setProblems([]);
    try {
      const r = await changeHomeBoards(homeId, editable
        ? { option: data.id, baseVersion: Number(data.version), ops, lang }
        : { ops, label: t("cc.newOption"), lang });
      if (r.status === "ok") {
        if (!editable) await loadSources(r.option || undefined);
        setData({ ...r, id: r.option, kind: "option", version: String(r.version) });
        setSaved(String(r.version));
        return true;
      }
      if (r.status === "conflict") {
        setError(t("bd.conflict"));
        setData({ ...r, id: r.option, kind: "option", version: String(r.version) });
      } else setProblems(r.problems ?? []);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
    return false;
  };

  const drop = async (h: Held | null, target: Target) => {
    if (!h || !d || busy) return;
    const why = refusal(h, target, d);
    if (why) { if (why !== "same") setError(t(`cc.why.${why}`, { max: d.types?.rcdMaxCircuits ?? 8 })); setHeld(null); return; }
    const ops = dropOps(h, target, d, { room: room || undefined, lang });
    setHeld(null);
    await apply(ops);
  };

  /** A block: dragged on a desktop, tapped on a phone. */
  const grab = (h: Held) => ({
    draggable: !busy,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DND, JSON.stringify(h)); e.dataTransfer.effectAllowed = "move"; setHeld(h); },
    onDragEnd: () => setHeld(null),
    onClick: (e: React.MouseEvent) => { e.stopPropagation(); setHeld((x) => (x && JSON.stringify(x) === JSON.stringify(h) ? null : h)); },
  });
  /** A target: takes a drop, or the tap after a block was tapped. */
  const takes = (target: Target) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DND)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData(DND);
      void drop(raw ? (JSON.parse(raw) as Held) : held, target);
    },
    onClick: () => { if (held) void drop(held, target); },
  });
  /** How a target looks while something is held: fits, does not fit its type, or refuses. */
  const mark = (target: Target, c?: Circuit) => {
    if (!held || !d) return "";
    if (refusal(held, target, d)) return held.kind === "endpoint" && target.kind === "circuit" && target.id === held.circuit ? "" : " is-no";
    if (c) { const f = fit(fns, heldFunctions(held, d), c.type); return f === "fit" ? " is-fit" : f === "misfit" ? " is-misfit" : " is-ok"; }
    return " is-ok";
  };
  const isHeld = (h: Held) => !!held && JSON.stringify(held) === JSON.stringify(h);

  if (!home) return <p className="ov-dim">{t("bd.noHome")}</p>;
  if (sources === null) return <p className="ov-dim">…</p>;

  const cols = d ? columns(d) : [];
  const loose_ = d ? loose(d.devices ?? [], d.circuits, t("cc.noRoom")) : [];
  const parts = palette(fns);
  const max = d?.types?.rcdMaxCircuits ?? 8;
  const heldName = (() => {
    if (!held || !d) return "";
    if (held.kind === "part") return fnLabel(fns, held.code, lang);
    if (held.kind === "device") return d.devices?.find((x) => x.iri === held.iri)?.label ?? "";
    if (held.kind === "endpoint") return d.circuits.flatMap((c) => c.endpoints ?? []).find((e) => e.iri === held.iri)?.label ?? "";
    return d.circuits.find((c) => c.id === held.id)?.label ?? "";
  })();

  return (
    <div className="cc" onClick={() => setHeld(null)}>
      <div className="sp-bar" onClick={(e) => e.stopPropagation()}>
        {sources.length > 0 && (
          <label className="sp-field">
            <span>{t("bd.source")}</span>
            <select className="inv-select" value={source} disabled={busy} onChange={(e) => setSource(e.target.value)}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        {data && <span className="ov-dim sp-state">{editable ? t("bd.editing") : t("cc.liveHint")}</span>}
        {data?.edition && <span className="ov-chip sp-chip">{data.country} · {data.edition}</span>}
        <Link className="ov-btn ov-btn--ghost" to="/boards/">{t("cc.toBoards")}</Link>
        {editable && <Link className="ov-btn ov-btn--ghost" to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("bd.promote")}</Link>}
        {busy ? <span className="ov-dim">{t("bd.saving")}</span> : saved && saved === data?.version && <span className="sp-saved">✓ {t("bd.saved", { v: saved })}</span>}
      </div>

      {!sources.length && <p className="ov-dim">{t("bd.noConfig")}</p>}
      {error && <p className="ov-err" onClick={(e) => { e.stopPropagation(); setError(""); }}>{error}</p>}
      {problems.length > 0 && <ul className="ov-err sp-problems">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      {sources.length > 0 && !d && !error && <p className="ov-dim">…</p>}
      {held && (
        <p className="cc-held" onClick={(e) => e.stopPropagation()}>
          {t(held.kind === "circuit" ? "cc.holdingCircuit" : "cc.holding", { name: heldName })}
          <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setHeld(null)}>{t("cc.cancel")}</button>
        </p>
      )}

      {d && !d.boards.length && <p className="ov-dim">{t("cc.noBoards")} <Link to="/boards/">{t("cc.toBoards")}</Link></p>}

      {d && d.boards.length > 0 && (
        <div className="cc-layout">
          <aside className="cc-side" onClick={(e) => e.stopPropagation()}>
            <section className={`cc-panel cc-loose${held?.kind === "endpoint" ? mark({ kind: "loose" }) : ""}`} {...takes({ kind: "loose" })}>
              <h2 className="cc-h">{t("cc.loose")}</h2>
              <p className="ov-dim cc-small">{held?.kind === "endpoint" ? t("cc.dropToLoosen") : t("cc.looseHint")}</p>
              {!loose_.length && <p className="ov-dim cc-small">{t("cc.allPlaced")}</p>}
              {loose_.map((g) => (
                <div key={g.room} className="cc-group">
                  <h3 className="cc-sub">{g.label}</h3>
                  {g.devices.map((x) => {
                    const h: Held = { kind: "device", iri: x.iri };
                    return (
                      <div key={x.iri} className="cc-row">
                        <button type="button" className={`cc-block cc-block--device${isHeld(h) ? " is-held" : ""}`} {...grab(h)} title={x.functions.map((c) => fnLabel(fns, c, lang, t("cap.other"))).join(" · ")}>
                          <Sym id={symbolOf(fns, (x.functions[0] ?? "").split("/other:")[0])} className="cc-sym" />
                          <span>{x.label}</span>
                          {wantedType(fns, x.functions) && <small>{t(`bd.ct.${wantedType(fns, x.functions)}`)}</small>}
                        </button>
                        {removing === x.iri
                          ? <button type="button" className="ov-btn ov-btn--ghost cc-small" disabled={busy} onClick={() => { setRemoving(""); void apply([{ op: "removeRoomDevice", device: x.iri }]); }}>{t("cc.removeSure")}</button>
                          : <button type="button" className="cc-x" aria-label={t("cc.remove")} title={t("cc.remove")} onClick={() => setRemoving(x.iri)}>×</button>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </section>

            <section className="cc-panel">
              <h2 className="cc-h">{t("cc.parts")}</h2>
              <label className="cc-small">
                {t("cc.partRoom")}{" "}
                <select className="inv-select" value={room} onChange={(e) => setRoom(e.target.value)}>
                  <option value="">{t("cc.noRoom")}</option>
                  {[...new Set(rooms.map((r) => r.floor))].map((floor) => (
                    <optgroup key={floor} label={floor || t("cap.noFloor")}>
                      {rooms.filter((r) => r.floor === floor).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              {parts.map((g) => (
                <details key={g.group.code} className="cc-group">
                  <summary className="cc-sub">{g.group.label[lang] || g.group.label.en}</summary>
                  {g.parts.map((p) => {
                    const h: Held = { kind: "part", code: p.code };
                    return (
                      <button key={p.code} type="button" className={`cc-block cc-block--part${isHeld(h) ? " is-held" : ""}`} {...grab(h)}>
                        <Sym id={p.symbol} className="cc-sym" />
                        <span>{p.label[lang] || p.label.en}</span>
                        <small>{trailOf(fns, p.code, lang)}</small>
                      </button>
                    );
                  })}
                </details>
              ))}
            </section>
          </aside>

          <div className="cc-main">
            {cols.map((col) => (
              <section key={col.board.id} className="cc-board" style={{ marginLeft: Math.min(col.depth, 3) * 16 }}>
                <h2 className="cc-h">
                  {col.board.label}
                  {col.board.fedBy && <small className="ov-dim"> · {t("cc.fedBy", { c: d.circuits.find((c) => c.id === col.board.fedBy?.circuit)?.label ?? "" })}</small>}
                </h2>
                <div className="cc-rcds">
                  {col.rcds.map(({ rcd, circuits }) => (
                    <div key={rcd.id} className={`cc-rcd${held?.kind === "circuit" ? mark({ kind: "rcd", id: rcd.id }) : ""}`} {...takes({ kind: "rcd", id: rcd.id })}>
                      <div className="cc-rcd-head">
                        <strong>{rcd.label}</strong>
                        <span className={`cc-count${rcd.circuits.length > max ? " is-over" : ""}`} title={t("cc.perRcd", { max })}>{rcd.circuits.length}/{max}</span>
                        <small className="ov-dim">{[rcd.rating && `${rcd.rating} A`, rcd.sensitivity && `${rcd.sensitivity} mA`, rcd.rcdType && `${t("cc.type")} ${rcd.rcdType}`].filter(Boolean).join(" · ")}</small>
                      </div>
                      {circuits.map((c) => circuitBlock(c, rcd.id))}
                      {adding === rcd.id
                        ? <AddCircuit t={t} types={d.types?.circuitTypes ?? Object.keys(CIRCUIT_DEFAULTS)} busy={busy} full={rcd.circuits.length >= max} max={max}
                          onCancel={() => setAdding("")} onAdd={async (op) => { if (await apply([{ ...op, rcd: rcd.id }, { op: "layout" }])) setAdding(""); }} />
                        : <button type="button" className="cc-add" disabled={busy} onClick={(e) => { e.stopPropagation(); setAdding(rcd.id); }}>+ {t("cc.addCircuit")}</button>}
                    </div>
                  ))}
                  {col.direct.length > 0 && (
                    <div className="cc-rcd cc-rcd--none">
                      <div className="cc-rcd-head"><strong>{t("cc.noRcd")}</strong></div>
                      {col.direct.map((c) => circuitBlock(c))}
                    </div>
                  )}
                  {!col.rcds.length && !col.direct.length && <p className="ov-dim cc-small">{t("cc.noRcds")} <Link to="/boards/">{t("cc.toBoards")}</Link></p>}
                </div>
              </section>
            ))}

            {d.findings.length > 0 && (
              <section className="cc-panel cc-findings">
                <h2 className="cc-h">{t("cc.findings", { n: d.findings.length })}</h2>
                <ul>
                  {d.findings.map((f, i) => (
                    <li key={i} className={`cc-f cc-f--${f.severity}`}><strong>{f.label}</strong> {f.message}{f.practice && <small className="ov-dim"> · {t("cc.practice")}</small>}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );

  function circuitBlock(c: Circuit, rcd?: string) {
    if (!d) return null;
    const feed = isFeed(c);
    const target: Target = { kind: "circuit", id: c.id };
    const own: Held = { kind: "circuit", id: c.id, rcd };
    const issues = findingsOf(d.findings, [c.id, ...(c.endpoints ?? []).map((e) => e.id)]);
    return (
      <div key={c.id} className={`cc-circuit${feed ? " cc-circuit--feed" : ""}${held && held.kind !== "circuit" ? mark(target, c) : ""}${isHeld(own) ? " is-held" : ""}`}
        {...(feed ? {} : takes(target))}>
        <div className="cc-circuit-head" {...(feed || !rcd ? {} : grab(own))} title={feed ? "" : t("cc.dragCircuit")}>
          <span className={`cc-ct cc-ct--${c.type ?? "x"}`}>{c.type ? t(`bd.ct.${c.type}`) : "?"}</span>
          <strong>{c.label}</strong>
          <small className="ov-dim">{[c.rating && `${c.rating} A`, c.section && `${c.section} mm²`].filter(Boolean).join(" · ")}</small>
          {issues.some((f) => f.severity === "error") ? <span className="cc-flag cc-flag--error">!</span> : issues.length ? <span className="cc-flag">!</span> : null}
        </div>
        {feed ? (
          <p className="ov-dim cc-small">{t("cc.feeds", { b: d.boards.find((b) => b.id === c.feeds)?.label ?? "" })}</p>
        ) : (
          <div className="cc-ends">
            {(c.endpoints ?? []).map((e) => {
              const h: Held = { kind: "endpoint", iri: e.iri, circuit: c.id };
              const f = fit(fns, e.functions, c.type);
              return (
                <span key={e.iri} className={`cc-end${f === "misfit" ? " is-misfit" : ""}${isHeld(h) ? " is-held" : ""}`} {...grab(h)}
                  title={[e.room?.label, ...e.functions.map((x) => fnLabel(fns, x, lang, t("cap.other")))].filter(Boolean).join(" · ")}>
                  <Sym id={symbolOf(fns, (e.functions[0] ?? "").split("/other:")[0]) ?? kindSymbol(e.kind)} className="cc-sym" />
                  <span>{e.label}{e.room && <small> · {e.room.label}</small>}</span>
                  <button type="button" className="cc-x" aria-label={t("cc.unhang")} disabled={busy}
                    onClick={(ev) => { ev.stopPropagation(); void apply([{ op: "removeEndpoint", item: e.iri }]); }}>×</button>
                </span>
              );
            })}
            {!(c.endpoints ?? []).length && <span className="ov-dim cc-small">{c.points ? t("cc.pointsOnly", { n: c.points }) : t("cc.empty")}</span>}
          </div>
        )}
        {issues.length > 0 && <ul className="cc-issues">{issues.map((f, i) => <li key={i} className={`cc-f cc-f--${f.severity}`}>{f.message}</li>)}</ul>}
      </div>
    );
  }
};

/** A point of the pro edge's kinds, by its symbol. */
const kindSymbol = (k?: string) => ({ socket: "nfc15100/socket-16a", light: "nfc15100/light-ceiling", switch: "nfc15100/switch-simple", appliance: "nfc15100/box-heating", outlet: "nfc15100/socket-32a" } as Record<string, string>)[k ?? ""];

/** "Controlled" or "Plain": the second level, under a part's name. */
const trailOf = (fns: Array<{ code: string; label: Record<string, string> }>, code: string, lang: string) => {
  const two = code.split("/").slice(0, 2).join("/");
  const f = fns.find((x) => x.code === two);
  return f ? f.label[lang] || f.label.en : "";
};

const AddCircuit: React.FC<{ t: TFn; types: string[]; busy: boolean; full: boolean; max: number; onCancel: () => void; onAdd: (op: Op) => Promise<void> }> = ({ t, types, busy, full, max, onCancel, onAdd }) => {
  const [type, setType] = React.useState("socket");
  const [label, setLabel] = React.useState("");
  const dflt = CIRCUIT_DEFAULTS[type] ?? { rating: 16, section: 2.5, curve: "B" };
  const [rating, setRating] = React.useState(dflt.rating);
  const [section, setSection] = React.useState(dflt.section);
  React.useEffect(() => { setRating(dflt.rating); setSection(dflt.section); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  if (full) return <p className="ov-err cc-small" onClick={(e) => { e.stopPropagation(); onCancel(); }}>{t("cc.why.rcdFull", { max })}</p>;
  return (
    <form className="cc-addform" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
      e.preventDefault();
      void onAdd({ op: "addCircuit", label: label.trim() || t(`bd.ct.${type}`), type, rating, section, curve: dflt.curve });
    }}>
      <select className="inv-select" value={type} onChange={(e) => setType(e.target.value)}>
        {types.filter((k) => k !== "sub_board_feed").map((k) => <option key={k} value={k}>{t(`bd.ct.${k}`)}</option>)}
      </select>
      <input className="ov-input" placeholder={t(`bd.ct.${type}`)} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
      <span className="cc-row">
        <input className="ov-input sp-num" type="number" min={1} max={125} value={rating} onChange={(e) => setRating(Number(e.target.value) || dflt.rating)} aria-label={t("bd.rating")} title={t("bd.rating")} />
        <span>A</span>
        <input className="ov-input sp-num" type="number" min={0.75} max={35} step={0.25} value={section} onChange={(e) => setSection(Number(e.target.value) || dflt.section)} aria-label={t("bd.section")} title={t("bd.section")} />
        <span>mm²</span>
      </span>
      <span className="cc-row">
        <button type="submit" className="ov-btn ov-btn--primary" disabled={busy}>{t("bd.add")}</button>
        <button type="button" className="ov-btn ov-btn--ghost" onClick={onCancel}>{t("cc.cancel")}</button>
      </span>
    </form>
  );
};
