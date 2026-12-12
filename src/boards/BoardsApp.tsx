/**
 * A home's distribution boards (darkfactory ADR 0027): the main board, its
 * sub-boards (each fed by a circuit of the board above) and, in Germany, the
 * meter cabinet. A rail view per board, rows × modules, with each RCD and the
 * breakers of its circuits in one colour; a form for what is selected; the
 * findings (the norm of the home's country as errors, DHC's checks as
 * warnings); a start from a board template; and a bill of materials from the
 * sellers' catalogues. Every change goes into a planning option, as on
 * Spaces, and is live once the option is promoted on Configurations.
 */
import * as React from "react";
import { Link } from "gatsby";
import { configurations } from "../utils/homeConfig";
import { changeHomeBoards, homeBoardBom, homeBoards } from "../utils/boards";
import { homeSpaces } from "../utils/spaces";
import { listSellers } from "../utils/market";
import { useT } from "../labels/i18n";
import { flatten, type Tree } from "../spaces/model";
import {
  boardTree, facts, findingsFor, fits, grid, groups, itemOf,
  type Board, type Circuit, type Finding, type Item, type Line, type Loaded, type Op, type Rcd, type Types,
} from "./model";

type TFn = (key: string, vars?: Record<string, unknown>) => string;
interface Here { homeId: string; orgId: string; role?: string }
interface Source { id: string; name: string; option: boolean }
interface Room { id: string; label: string }

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const HUES = [190, 32, 140, 280, 350, 60, 230, 100];
const hue = (g: number | undefined) => (g === undefined ? undefined : HUES[g % HUES.length]);

export const BoardsApp: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [data, setData] = React.useState<Loaded | null>(null);
  const [types, setTypes] = React.useState<Types | null>(null);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [boardId, setBoardId] = React.useState("");
  const [sel, setSel] = React.useState("");
  const [tab, setTab] = React.useState<"board" | "bom">("board");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [problems, setProblems] = React.useState<string[]>([]);
  const [saved, setSaved] = React.useState("");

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
    setSources(null); setData(null); setSel(""); setBoardId(""); setError(""); setProblems([]); setSaved("");
    loadSources().catch((e) => { setError(message(e)); setSources([]); });
  }, [homeId, loadSources]);

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setData(null); setProblems([]);
    homeBoards(homeId, source, { types: !types, lang }).then((r: Loaded) => {
      if (!live) return;
      if (r.types) setTypes(r.types);
      setData(r);
    }).catch((e: unknown) => live && setError(message(e)));
    homeSpaces(homeId, source).then((r: { tree: Tree }) => {
      if (live) setRooms(flatten(r.tree).filter((x) => x.n.kind === "room").map((x) => ({ id: x.n.id, label: x.n.label })));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [homeId, source, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const editable = data?.kind === "option";
  const tree = React.useMemo(() => boardTree(data?.boards ?? []), [data]);
  const board = data?.boards.find((b) => b.id === boardId) ?? tree.find((x) => x.b.kind === "board")?.b ?? tree[0]?.b;

  /** Send ops: into the open option, or into a new one made from the live configuration. */
  const apply = async (ops: Op[], label?: string): Promise<Record<string, string> | null> => {
    if (!data || !ops.length) return null;
    setBusy(true); setError(""); setProblems([]);
    try {
      const r = await changeHomeBoards(homeId, editable
        ? { option: data.id, baseVersion: Number(data.version), ops, lang }
        : { ops, label: label ?? t("bd.newOption"), lang });
      if (r.status === "ok") {
        if (!editable) await loadSources(r.option || undefined);
        setData({ ...r, id: r.option, kind: "option", version: String(r.version) });
        setSaved(String(r.version));
        setBusy(false);
        return r.refs ?? {};
      }
      if (r.status === "conflict") {
        setError(t("bd.conflict"));
        setData({ ...r, id: r.option, kind: "option", version: String(r.version) });
      } else setProblems(r.problems ?? []);
    } catch (e) { setError(message(e)); }
    setBusy(false);
    return null;
  };

  if (!home) return <p className="ov-dim">{t("bd.noHome")}</p>;
  if (sources === null) return <p className="ov-dim">…</p>;

  return (
    <div className="bd">
      <div className="sp-bar">
        {sources.length > 0 && (
          <label className="sp-field">
            <span>{t("bd.source")}</span>
            <select className="inv-select" value={source} disabled={busy} onChange={(e) => { setSource(e.target.value); setSel(""); setBoardId(""); }}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        <div className="sp-tabs" role="tablist">
          {(["board", "bom"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`ov-btn ${tab === k ? "ov-btn--primary" : "ov-btn--ghost"}`} onClick={() => setTab(k)}>
              {t(`bd.tab.${k}`)}
            </button>
          ))}
        </div>
        {data && <span className="ov-dim sp-state">{editable ? t("bd.editing") : t("bd.readOnly")}</span>}
        {data?.edition && <span className="ov-chip sp-chip" title={t("bd.editionHelp")}>{data.country} · {data.edition}</span>}
        {editable && <Link className="ov-btn ov-btn--ghost" to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("bd.promote")}</Link>}
        {busy ? <span className="ov-dim">{t("bd.saving")}</span>
          : saved && saved === data?.version && <span className="sp-saved">✓ {t("bd.saved", { v: saved })}</span>}
      </div>

      {!sources.length && <p className="ov-dim">{t("bd.noConfig")}</p>}
      {error && <p className="ov-err">{error}</p>}
      {problems.length > 0 && <ul className="ov-err sp-problems">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      {sources.length > 0 && !data && !error && <p className="ov-dim">…</p>}

      {data && tab === "board" && !data.boards.length && (
        <TemplatePanel types={types} rooms={rooms} t={t} busy={busy}
          onStart={(op) => apply([op], t("bd.fromTemplateOption"))} />
      )}

      {data && tab === "board" && data.boards.length > 0 && board && (
        <div className="bd-main">
          <div className="bd-side">
            <BoardList tree={tree} current={board.id} t={t} findings={data.findings}
              onPick={(id) => { setBoardId(id); setSel(id); }} />
            <AddBoard data={data} board={board} rooms={rooms} t={t} busy={busy} onOps={(ops) => apply(ops)} />
            <Findings all={data.findings} t={t} onPick={(id) => {
              const at = itemOf(data.boards, data.circuits, id);
              if (at) { setBoardId(at.board.id); setSel(id); } else if (data.boards.some((b) => b.id === id)) { setBoardId(id); setSel(id); } else setSel(id);
            }} />
          </div>
          <div className="bd-centre">
            {board.kind === "cabinet"
              ? <Cabinet b={board} t={t} />
              : <Rail b={board} data={data} sel={sel} setSel={setSel} t={t} busy={busy} onOps={(ops) => apply(ops)} />}
          </div>
          <Form key={sel + data.version} data={data} board={board} sel={sel} rooms={rooms} types={types} t={t} busy={busy}
            setSel={setSel} onOps={(ops) => apply(ops)} />
        </div>
      )}

      {data && tab === "bom" && <Bom homeId={homeId} source={source} data={data} t={t} busy={busy} onOps={(ops) => apply(ops)} />}
    </div>
  );
};

/* -- the boards, as a tree ------------------------------------------------ */

const BoardList: React.FC<{ tree: Array<{ b: Board; depth: number }>; current: string; t: TFn; findings: Finding[]; onPick: (id: string) => void }> =
  ({ tree, current, t, findings, onPick }) => (
    <div className="sp-outline" role="tree">
      {tree.map(({ b, depth }) => {
        const bad = findings.filter((f) => f.item === b.id && f.severity !== "info");
        const pct = b.capacity ? Math.min(100, Math.round((b.used / b.capacity) * 100)) : 0;
        return (
          <div key={b.id} role="treeitem" aria-selected={current === b.id} className={`sp-row ${current === b.id ? "is-sel" : ""}`} style={{ paddingLeft: `${0.6 + depth * 1.2}rem` }}>
            <button type="button" className="sp-row__main" onClick={() => onPick(b.id)}>
              <span className="sp-row__icon" aria-hidden>{b.kind === "cabinet" ? "▤" : depth ? "↳" : "▦"}</span>
              <span className="sp-row__name">{b.label}</span>
              {b.kind === "board" && (
                <span className="bd-fill" title={t("bd.used", { used: b.used, cap: b.capacity })}>
                  <span style={{ width: `${pct}%` }} className={pct > 80 ? "is-full" : ""} />
                </span>
              )}
              {b.room && <span className="ov-dim sp-fact">{b.room.label}</span>}
              {bad.length > 0 && <span className={`bd-dot is-${bad[0].severity}`} title={bad.map((f) => f.message).join("\n")}>●</span>}
            </button>
          </div>
        );
      })}
    </div>
  );

/* -- the rail view -------------------------------------------------------- */

const Rail: React.FC<{ b: Board; data: Loaded; sel: string; setSel: (id: string) => void; t: TFn; busy: boolean; onOps: (ops: Op[]) => void }> =
  ({ b, data, sel, setSel, t, busy, onOps }) => {
    const g = React.useMemo(() => groups(data.rcds, data.circuits), [data]);
    const cells = grid(b);
    const picked = itemOf(data.boards, data.circuits, sel);
    const moving = picked && picked.board.id === b.id ? picked.item : null;
    const loose = b.items.filter((i) => (!i.row || !i.slot) && i.modules > 0);
    const name = (it: Item) => (it.circuit ? data.circuits.find((c) => c.id === it.circuit)?.label ?? it.label : it.label);
    const drop = (row: number, slot: number) => {
      if (!moving || busy) return;
      if (fits(b, moving, row, slot)) onOps([{ op: "place", item: moving.id, row, slot }]);
    };
    return (
      <div className="bd-rail">
        <div className="bd-rail__head">
          <h3>{b.label}</h3>
          <span className="ov-dim">{t("bd.size", { rows: b.rows, per: b.modulesPerRow })} · {t("bd.used", { used: b.used, cap: b.capacity })}</span>
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy || !loose.length} onClick={() => onOps([{ op: "layout", boards: [b.id] }])}>{t("bd.layout")}</button>
        </div>
        {moving && <p className="ov-dim bd-hint">{t("bd.moveHint", { name: name(moving) })}</p>}
        {cells.map((row, r) => (
          <div key={r} className="bd-row" style={{ gridTemplateColumns: `repeat(${b.modulesPerRow}, minmax(0, 1fr))` }} aria-label={t("bd.row", { n: r + 1 })}>
            {row.map((at, s) => (at ? null : (
              <button key={`f${s}`} type="button" className={`bd-slot ${moving && fits(b, moving, r + 1, s + 1) ? "is-target" : ""}`} style={{ gridColumn: `${s + 1} / span 1` }}
                disabled={!moving || busy} title={t("bd.slot", { row: r + 1, slot: s + 1 })} onClick={() => drop(r + 1, s + 1)} />
            )))}
            {b.items.filter((i) => i.row === r + 1 && i.slot).map((it) => {
              const h = hue(g.get(it.id));
              return (
                <button key={it.id} type="button" className={`bd-item is-${it.kind} ${sel === it.id || sel === it.circuit ? "is-sel" : ""}`}
                  style={{ gridColumn: `${it.slot} / span ${Math.max(1, it.modules)}`, ...(h !== undefined ? { ["--h" as string]: h } : {}) }}
                  title={`${name(it)} · ${facts(it)}`} onClick={() => setSel(it.circuit ?? it.id)}>
                  <span className="bd-item__kind">{t(`bd.kind.${it.kind}`)}</span>
                  <span className="bd-item__name">{name(it)}</span>
                  <span className="bd-item__facts">{facts(it)}</span>
                </button>
              );
            })}
          </div>
        ))}
        {loose.length > 0 && (
          <div className="sp-plan__rest">
            <span className="ov-dim">{t("bd.unplaced")}</span>
            {loose.map((it) => (
              <button key={it.id} type="button" className={`ov-chip ${sel === it.id || sel === it.circuit ? "is-on" : ""}`} onClick={() => setSel(it.circuit ?? it.id)}>
                {name(it)} ({it.modules})
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

const Cabinet: React.FC<{ b: Board; t: TFn }> = ({ b, t }) => (
  <div className="bd-rail">
    <div className="bd-rail__head"><h3>{b.label}</h3><span className="ov-dim">{t("bd.cabinetHelp")}</span></div>
    <div className="bd-cabinet">
      {b.fields.map((f) => <div key={f.id} className={`bd-field is-${f.kind}`}>{t(`bd.field.${f.kind}`)}</div>)}
    </div>
  </div>
);

/* -- findings ------------------------------------------------------------- */

const Findings: React.FC<{ all: Finding[]; t: TFn; onPick: (id: string) => void }> = ({ all, t, onPick }) => {
  if (!all.length) return <p className="bd-ok">✓ {t("bd.noFindings")}</p>;
  const order = { error: 0, warning: 1, info: 2 };
  return (
    <div className="bd-findings">
      <h4>{t("bd.findings")}</h4>
      <ul>
        {[...all].sort((a, b) => order[a.severity] - order[b.severity]).map((f, i) => (
          <li key={i} className={`is-${f.severity}`}>
            <button type="button" onClick={() => f.item && onPick(f.item)} disabled={!f.item}>
              <span className="bd-sev">{t(`bd.sev.${f.severity}`)}</span> {f.message}
              {f.practice && <span className="ov-dim bd-ver" title={t("bd.practiceHelp")}> · {t("bd.practice", { v: f.practice })}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* -- adding boards -------------------------------------------------------- */

const AddBoard: React.FC<{ data: Loaded; board: Board; rooms: Room[]; t: TFn; busy: boolean; onOps: (ops: Op[]) => void }> =
  ({ data, board, rooms, t, busy, onOps }) => {
    const [open, setOpen] = React.useState(false);
    const [label, setLabel] = React.useState("");
    const [rows, setRows] = React.useState(2);
    const [per, setPer] = React.useState(12);
    const [room, setRoom] = React.useState("");
    const [amps, setAmps] = React.useState(32);
    const parent = board.kind === "board" ? board : data.boards.find((b) => b.kind === "board");
    const hasCabinet = data.boards.some((b) => b.kind === "cabinet");
    return (
      <div className="bd-add">
        {!open ? (
          <div className="sp-chips">
            {parent && <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => setOpen(true)}>+ {t("bd.addSub")}</button>}
            {data.country === "DE" && !hasCabinet && (
              <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => onOps([{ op: "addMeterCabinet", label: t("bd.cabinet") }])}>+ {t("bd.addCabinet")}</button>
            )}
          </div>
        ) : (
          <form className="sp-form" onSubmit={(e) => {
            e.preventDefault();
            if (!parent) return;
            onOps([{ op: "addSubBoard", parent: parent.id, label: label.trim() || t("bd.subBoard"), rows, modulesPerRow: per, ...(room ? { room } : {}), feed: { rating: amps, section: amps > 32 ? 10 : 6, phase: 3 } }]);
            setOpen(false);
          }}>
            <h3>{t("bd.addSubUnder", { name: parent?.label ?? "" })}</h3>
            <label className="sp-field"><span>{t("bd.name")}</span><input className="ov-input" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder={t("bd.subBoard")} /></label>
            <div className="sp-bar">
              <label className="sp-field"><span>{t("bd.rows")}</span><input className="ov-input sp-num" type="number" min={1} max={8} value={rows} onChange={(e) => setRows(Number(e.target.value) || 1)} /></label>
              <label className="sp-field"><span>{t("bd.perRow")}</span><input className="ov-input sp-num" type="number" min={4} max={40} value={per} onChange={(e) => setPer(Number(e.target.value) || 12)} /></label>
              <label className="sp-field"><span>{t("bd.feedRating")}</span><input className="ov-input sp-num" type="number" min={16} max={125} value={amps} onChange={(e) => setAmps(Number(e.target.value) || 32)} /></label>
            </div>
            <RoomPick rooms={rooms} value={room} onChange={setRoom} t={t} />
            <div className="sp-form__foot">
              <button type="submit" className="ov-btn ov-btn--primary" disabled={busy}>{t("bd.add")}</button>
              <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setOpen(false)}>{t("bd.cancel")}</button>
            </div>
          </form>
        )}
      </div>
    );
  };

const RoomPick: React.FC<{ rooms: Room[]; value: string; onChange: (v: string) => void; t: TFn }> = ({ rooms, value, onChange, t }) => (
  <label className="sp-field">
    <span>{t("bd.room")}</span>
    <select className="inv-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("bd.noRoom")}</option>
      {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
    </select>
  </label>
);

/* -- the form of what is selected ----------------------------------------- */

const Num: React.FC<{ label: string; value?: number; min?: number; max?: number; step?: number; busy: boolean; onSet: (v: number) => void }> =
  ({ label, value, min, max, step, busy, onSet }) => (
    <label className="sp-field">
      <span>{label}</span>
      <input className="ov-input sp-num" type="number" defaultValue={value} min={min} max={max} step={step ?? 1} disabled={busy}
        onBlur={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v) && v !== value) onSet(v); }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    </label>
  );
const Text: React.FC<{ label: string; value?: string; busy: boolean; onSet: (v: string) => void }> = ({ label, value, busy, onSet }) => (
  <label className="sp-field">
    <span>{label}</span>
    <input className="ov-input" defaultValue={value ?? ""} maxLength={80} disabled={busy}
      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== value) onSet(v); }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  </label>
);

const Form: React.FC<{
  data: Loaded; board: Board; sel: string; rooms: Room[]; types: Types | null; t: TFn; busy: boolean;
  setSel: (id: string) => void; onOps: (ops: Op[]) => Promise<Record<string, string> | null>;
}> = ({ data, board, sel, rooms, types, t, busy, setSel, onOps }) => {
  const circuit = data.circuits.find((c) => c.id === sel);
  const rcd = data.rcds.find((r) => r.id === sel);
  const theBoard = data.boards.find((b) => b.id === sel) ?? (!sel ? board : undefined);
  const at = itemOf(data.boards, data.circuits, sel);
  const notes = findingsFor(data.findings, [sel, ...(circuit?.breaker ? [circuit.breaker] : [])]);
  const remove = (id: string) => onOps([{ op: "remove", item: id }]).then((r) => r && setSel(""));
  const Notes = () => (notes.length ? <ul className="bd-notes">{notes.map((f, i) => <li key={i} className={`is-${f.severity}`}>{f.message}</li>)}</ul> : null);

  if (circuit) {
    const feed = circuit.type === "sub_board_feed";
    return (
      <aside className="sp-form">
        <h3>⚡ {circuit.label}</h3>
        <Notes />
        <Text label={t("bd.name")} value={circuit.label} busy={busy} onSet={(v) => onOps([{ op: "setCircuit", circuit: circuit.id, label: v }])} />
        {!feed && (
          <label className="sp-field">
            <span>{t("bd.circuitType")}</span>
            <select className="inv-select" value={circuit.type ?? ""} disabled={busy} onChange={(e) => onOps([{ op: "setCircuit", circuit: circuit.id, type: e.target.value }])}>
              {(types?.circuitTypes ?? []).filter((k) => k !== "sub_board_feed").map((k) => <option key={k} value={k}>{t(`bd.ct.${k}`)}</option>)}
            </select>
          </label>
        )}
        {feed && <p className="ov-dim">{t("bd.feeds", { name: data.boards.find((b) => b.id === circuit.feeds)?.label ?? "" })}</p>}
        <div className="sp-bar">
          <Num label={t("bd.rating")} value={circuit.rating} min={1} max={125} busy={busy} onSet={(v) => onOps([{ op: "setCircuit", circuit: circuit.id, rating: v }])} />
          <Num label={t("bd.section")} value={circuit.section} min={0.75} max={35} step={0.25} busy={busy} onSet={(v) => onOps([{ op: "setCircuit", circuit: circuit.id, section: v }])} />
          <label className="sp-field">
            <span>{t("bd.phase")}</span>
            <select className="inv-select" value={circuit.phase} disabled={busy} onChange={(e) => onOps([{ op: "setCircuit", circuit: circuit.id, phase: Number(e.target.value) }])}>
              <option value={1}>{t("bd.phase1")}</option><option value={3}>{t("bd.phase3")}</option>
            </select>
          </label>
          {!feed && <Num label={t("bd.points")} value={circuit.points} min={1} max={99} busy={busy} onSet={(v) => onOps([{ op: "setCircuit", circuit: circuit.id, points: v }])} />}
        </div>
        {!feed && <Text label={t("bd.appliance")} value={circuit.appliance} busy={busy} onSet={(v) => onOps([{ op: "setCircuit", circuit: circuit.id, appliance: v }])} />}
        {!feed && (
          <label className="sp-field">
            <span>{t("bd.belowRcd")}</span>
            <select className="inv-select" value={circuit.rcd ?? ""} disabled={busy} onChange={(e) => e.target.value && onOps([{ op: "moveCircuit", circuit: circuit.id, rcd: e.target.value }])}>
              {!circuit.rcd && <option value="">{t("bd.noRcd")}</option>}
              {data.rcds.map((r) => <option key={r.id} value={r.id}>{r.label} ({data.boards.find((b) => b.items.some((i) => i.id === r.id))?.label})</option>)}
            </select>
          </label>
        )}
        {at && <Placement it={at.item} b={at.board} t={t} busy={busy} onOps={onOps} />}
        <div className="sp-form__foot">
          {!feed && <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy} onClick={() => remove(circuit.id)}>{t("bd.remove")}</button>}
          {feed && <span className="ov-dim">{t("bd.feedRemove")}</span>}
        </div>
      </aside>
    );
  }

  if (rcd) {
    return (
      <aside className="sp-form">
        <h3>⏚ {rcd.label}</h3>
        <Notes />
        <Text label={t("bd.name")} value={rcd.label} busy={busy} onSet={(v) => onOps([{ op: "setRcd", rcd: rcd.id, label: v }])} />
        <div className="sp-bar">
          <Num label={t("bd.rating")} value={rcd.rating} min={16} max={125} busy={busy} onSet={(v) => onOps([{ op: "setRcd", rcd: rcd.id, rating: v }])} />
          <label className="sp-field">
            <span>{t("bd.sensitivity")}</span>
            <select className="inv-select" value={rcd.sensitivity ?? 30} disabled={busy} onChange={(e) => onOps([{ op: "setRcd", rcd: rcd.id, sensitivity: Number(e.target.value) }])}>
              {(types?.sensitivities ?? [30]).map((s) => <option key={s} value={s}>{s} mA</option>)}
            </select>
          </label>
          <label className="sp-field">
            <span>{t("bd.rcdType")}</span>
            <select className="inv-select" value={rcd.rcdType ?? "A"} disabled={busy} onChange={(e) => onOps([{ op: "setRcd", rcd: rcd.id, type: e.target.value }])}>
              {(types?.rcdTypes ?? ["A"]).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <div className="sp-located">
          <h4>{t("bd.circuitsBelow", { n: rcd.circuits.length })}</h4>
          <ul>{rcd.circuits.map((c) => <li key={c}><button type="button" className="bd-link" onClick={() => setSel(c)}>{data.circuits.find((x) => x.id === c)?.label ?? c}</button></li>)}</ul>
        </div>
        <AddCircuit rcd={rcd} types={types} t={t} busy={busy} onOps={onOps} setSel={setSel} />
        {at && <Placement it={at.item} b={at.board} t={t} busy={busy} onOps={onOps} />}
        <div className="sp-form__foot">
          <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy || rcd.circuits.length > 0} title={rcd.circuits.length ? t("bd.rcdHolds") : ""} onClick={() => remove(rcd.id)}>{t("bd.remove")}</button>
        </div>
      </aside>
    );
  }

  if (theBoard) {
    return (
      <aside className="sp-form">
        <h3>▦ {theBoard.label}</h3>
        <Notes />
        <Text label={t("bd.name")} value={theBoard.label} busy={busy} onSet={(v) => onOps([{ op: "setBoard", board: theBoard.id, label: v }])} />
        {theBoard.kind === "board" && (
          <div className="sp-bar">
            <Num label={t("bd.rows")} value={theBoard.rows} min={1} max={8} busy={busy} onSet={(v) => onOps([{ op: "setBoard", board: theBoard.id, rows: v }])} />
            <Num label={t("bd.perRow")} value={theBoard.modulesPerRow} min={4} max={40} busy={busy} onSet={(v) => onOps([{ op: "setBoard", board: theBoard.id, modulesPerRow: v }])} />
          </div>
        )}
        <RoomPick rooms={rooms} value={theBoard.room ? theBoard.room.iri.replace(/^.*\//, "") : ""} t={t}
          onChange={(v) => onOps([{ op: "setBoard", board: theBoard.id, room: v || null }])} />
        {theBoard.fedBy && (
          <p className="ov-dim">{t("bd.fedBy", { circuit: data.circuits.find((c) => c.id === theBoard.fedBy!.circuit)?.label ?? "", from: data.boards.find((b) => b.id === theBoard.fedBy!.from)?.label ?? "" })}
            {" "}<button type="button" className="bd-link" onClick={() => setSel(theBoard.fedBy!.circuit)}>{t("bd.showFeed")}</button></p>
        )}
        {theBoard.kind === "board" && <AddOnBoard b={theBoard} types={types} t={t} busy={busy} onOps={onOps} setSel={setSel} />}
        <div className="sp-form__foot">
          <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy || theBoard.items.length > 0} title={theBoard.items.length ? t("bd.boardHolds") : ""}
            onClick={() => remove(theBoard.id)}>{t("bd.remove")}</button>
        </div>
      </aside>
    );
  }

  if (at) {
    const it = at.item;
    return (
      <aside className="sp-form">
        <h3>{t(`bd.kind.${it.kind}`)}: {it.label}</h3>
        <Notes />
        <Placement it={it} b={at.board} t={t} busy={busy} onOps={onOps} />
        <div className="sp-form__foot">
          <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy} onClick={() => remove(it.id)}>{t("bd.remove")}</button>
        </div>
      </aside>
    );
  }
  return <aside className="sp-form ov-dim">{t("bd.pick")}</aside>;
};

const Placement: React.FC<{ it: Item; b: Board; t: TFn; busy: boolean; onOps: (ops: Op[]) => void }> = ({ it, b, t, busy, onOps }) => (
  <p className="ov-dim bd-place">
    {it.row && it.slot ? t("bd.placedAt", { board: b.label, row: it.row, slot: it.slot }) : t("bd.notPlaced", { board: b.label })}
    {" · "}{t("bd.modules", { n: it.modules })}
    {it.row && <> {" "}<button type="button" className="bd-link" disabled={busy} onClick={() => onOps([{ op: "place", item: it.id, row: null }])}>{t("bd.unplace")}</button></>}
  </p>
);

const AddCircuit: React.FC<{ rcd: Rcd; types: Types | null; t: TFn; busy: boolean; onOps: (ops: Op[]) => Promise<Record<string, string> | null>; setSel: (id: string) => void }> =
  ({ rcd, types, t, busy, onOps, setSel }) => {
    const [label, setLabel] = React.useState("");
    const [type, setType] = React.useState("socket");
    const [rating, setRating] = React.useState(16);
    const [section, setSection] = React.useState(2.5);
    return (
      <form className="sp-add bd-addform" onSubmit={async (e) => {
        e.preventDefault();
        const r = await onOps([{ op: "addCircuit", rcd: rcd.id, label: label.trim() || t(`bd.ct.${type}`), type, rating, section, ref: "c" }, { op: "layout" }]);
        if (r?.c) setSel(r.c.replace(/^.*\//, ""));
        setLabel("");
      }}>
        <strong>{t("bd.addCircuit")}</strong>
        <select className="inv-select" value={type} onChange={(e) => setType(e.target.value)}>
          {(types?.circuitTypes ?? []).filter((k) => k !== "sub_board_feed").map((k) => <option key={k} value={k}>{t(`bd.ct.${k}`)}</option>)}
        </select>
        <input className="ov-input" placeholder={t(`bd.ct.${type}`)} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
        <input className="ov-input sp-num" type="number" min={1} max={125} value={rating} onChange={(e) => setRating(Number(e.target.value) || 16)} aria-label={t("bd.rating")} title={t("bd.rating")} />
        <input className="ov-input sp-num" type="number" min={0.75} max={35} step={0.25} value={section} onChange={(e) => setSection(Number(e.target.value) || 2.5)} aria-label={t("bd.section")} title={t("bd.section")} />
        <button type="submit" className="ov-btn ov-btn--primary" disabled={busy}>{t("bd.add")}</button>
      </form>
    );
  };

const AddOnBoard: React.FC<{ b: Board; types: Types | null; t: TFn; busy: boolean; onOps: (ops: Op[]) => Promise<Record<string, string> | null>; setSel: (id: string) => void }> =
  ({ b, types, t, busy, onOps, setSel }) => {
    const [kind, setKind] = React.useState("rcd");
    const [rating, setRating] = React.useState(40);
    const [sens, setSens] = React.useState(30);
    const [rtype, setRtype] = React.useState("A");
    return (
      <form className="sp-add bd-addform" onSubmit={async (e) => {
        e.preventDefault();
        const op: Op = kind === "rcd"
          ? { op: "addRcd", board: b.id, rating, sensitivity: sens, type: rtype, ref: "n" }
          : { op: "addDevice", board: b.id, kind, label: t(`bd.kind.${kind}`), ...(kind === "main_breaker" ? { rating } : {}), ref: "n" };
        const r = await onOps([op, { op: "layout", boards: [b.id] }]);
        if (r?.n) setSel(r.n.replace(/^.*\//, ""));
      }}>
        <strong>{t("bd.addOnBoard")}</strong>
        <select className="inv-select" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="rcd">{t("bd.kind.rcd")}</option>
          {(types?.devices ?? []).filter((d) => d.kind !== "breaker" && d.kind !== "fuse").map((d) => <option key={d.kind} value={d.kind}>{t(`bd.kind.${d.kind}`)}</option>)}
        </select>
        {(kind === "rcd" || kind === "main_breaker") && <input className="ov-input sp-num" type="number" min={16} max={125} value={rating} onChange={(e) => setRating(Number(e.target.value) || 40)} aria-label={t("bd.rating")} title={t("bd.rating")} />}
        {kind === "rcd" && (
          <>
            <select className="inv-select" value={sens} onChange={(e) => setSens(Number(e.target.value))} aria-label={t("bd.sensitivity")}>
              {(types?.sensitivities ?? [30]).map((s) => <option key={s} value={s}>{s} mA</option>)}
            </select>
            <select className="inv-select" value={rtype} onChange={(e) => setRtype(e.target.value)} aria-label={t("bd.rcdType")}>
              {(types?.rcdTypes ?? ["A"]).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </>
        )}
        <button type="submit" className="ov-btn ov-btn--primary" disabled={busy}>{t("bd.add")}</button>
      </form>
    );
  };

/* -- starting from a template --------------------------------------------- */

const TemplatePanel: React.FC<{ types: Types | null; rooms: Room[]; t: TFn; busy: boolean; onStart: (op: Op) => void }> = ({ types, rooms, t, busy, onStart }) => {
  const tech = rooms.find((r) => /technik|technique|technical|gtl/i.test(r.label));
  const [room, setRoom] = React.useState(tech?.id ?? "");
  React.useEffect(() => { if (!room && tech) setRoom(tech.id); }, [tech]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = types?.templates ?? [];
  return (
    <section className="sp-guide">
      <h3>{t("bd.start")}</h3>
      <p className="ov-dim">{types?.edition ? t("bd.startIntro", { edition: types.edition }) : t("bd.noEdition")}</p>
      <RoomPick rooms={rooms} value={room} onChange={setRoom} t={t} />
      <div className="bd-templates">
        {list.map((x) => (
          <article key={x.id} className="bd-template">
            <h4>{x.label}</h4>
            <p className="ov-dim">
              {t("bd.templateFacts", { rcds: x.rcds, circuits: x.circuits, rows: x.rows, per: x.modulesPerRow })}
              {x.subBoards > 0 && ` · ${t("bd.templateSubs", { n: x.subBoards })}`}
              {x.meterCabinet && ` · ${t("bd.cabinet")}`}
            </p>
            {!x.verified && <span className="ov-chip sp-chip bd-unverified">{t("bd.unverified")}</span>}
            {x.pack && <span className="ov-chip sp-chip bd-pack" title={x.pack.practiceVersion ? t("bd.practice", { v: x.pack.practiceVersion }) : ""}>{t("bd.inPack", { name: x.pack.label })}</span>}
            {x.locked
              ? <span className="ov-dim bd-locked">🔒 {t("bd.locked")}</span>
              : <button type="button" className="ov-btn ov-btn--primary" disabled={busy} onClick={() => onStart({ op: "fromTemplate", template: x.id, ...(room ? { room } : {}) })}>{t("bd.useTemplate")}</button>}
          </article>
        ))}
      </div>
      {!list.length && types?.edition && <p className="ov-dim">{t("bd.noTemplates")}</p>}
      <button type="button" className="ov-btn ov-btn--ghost" disabled={busy}
        onClick={() => onStart({ op: "addBoard", label: t("bd.mainBoard"), rows: 2, modulesPerRow: 13, ...(room ? { room } : {}) })}>{t("bd.emptyBoard")}</button>
    </section>
  );
};

/* -- the bill of materials ------------------------------------------------ */

const Bom: React.FC<{ homeId: string; source: string; data: Loaded; t: TFn; busy: boolean; onOps: (ops: Op[]) => Promise<unknown> }> =
  ({ homeId, source, data, t, busy, onOps }) => {
    const [sellers, setSellers] = React.useState<Array<{ id: string; name?: string }>>([]);
    const [pick, setPick] = React.useState<string[]>([]);
    const [lines, setLines] = React.useState<Line[] | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [err, setErr] = React.useState("");
    React.useEffect(() => { listSellers().then((s: Array<{ id: string; name?: string }>) => setSellers(s)).catch(() => undefined); }, []);
    const run = async () => {
      setLoading(true); setErr("");
      try { setLines(((await homeBoardBom(homeId, source, pick.length ? pick : null)) as { lines: Line[] }).lines); } catch (e) { setErr(message(e)); }
      setLoading(false);
    };
    React.useEffect(() => { setLines(null); }, [source, data.version]);
    const boardName = (id: string) => data.boards.find((b) => b.id === id)?.label ?? id;
    const missing = lines?.filter((l) => l.need && !l.article).length ?? 0;
    const keepAll = () => lines && onOps(lines.filter((l) => l.article && !data.boards.flatMap((b) => [b, ...b.items]).find((x) => x.id === l.item)?.article)
      .map((l) => ({ op: "assignArticle", item: l.item, seller: l.article!.seller, reference: l.article!.reference })));
    return (
      <section className="bd-bom">
        <p className="ov-dim">{t("bd.bomIntro", { country: data.country ?? "" })}</p>
        <div className="sp-chips">
          {sellers.map((s) => {
            const on = pick.includes(s.id);
            return <button key={s.id} type="button" className={`ov-chip ${on ? "is-on" : ""}`} onClick={() => setPick(on ? pick.filter((x) => x !== s.id) : [...pick, s.id])}>{s.name || s.id}</button>;
          })}
          <button type="button" className="ov-btn ov-btn--primary" disabled={loading || !data.boards.length} onClick={run}>{t("bd.makeBom")}</button>
        </div>
        {err && <p className="ov-err">{err}</p>}
        {loading && <p className="ov-dim">…</p>}
        {lines && (
          <>
            <p className={missing ? "ov-err" : "bd-ok"}>{missing ? t("bd.bomMissing", { n: missing }) : `✓ ${t("bd.bomComplete")}`}</p>
            <table className="bd-table">
              <thead><tr><th>{t("bd.board")}</th><th>{t("bd.item")}</th><th>{t("bd.article")}</th><th /></tr></thead>
              <tbody>
                {lines.map((l, i) => {
                  const kept = data.boards.flatMap((b) => [b, ...b.items]).find((x) => x.id === l.item)?.article;
                  return (
                    <tr key={i} className={l.article ? "" : "is-missing"}>
                      <td>{boardName(l.board)}</td>
                      <td>{l.label}</td>
                      <td>
                        {l.article ? <><strong>{l.article.reference}</strong> {l.article.label} <span className="ov-dim">({l.article.seller})</span>{l.article.unverified && <span className="ov-chip sp-chip bd-unverified">{t("bd.unverified")}</span>}
                          {l.preferred && <span className="ov-chip sp-chip bd-pack" title={t("bd.preferredHelp")}>{t("bd.preferred")}</span>}
                          {l.equivalentOf && <div className="ov-dim bd-eq">{t("bd.equivalentOf", { ref: l.equivalentOf.replace("/", " ") })}</div>}</>
                          : <span className="ov-dim">{l.problem}</span>}
                      </td>
                      <td>{kept ? <span className="ov-dim" title={t("bd.keptHelp")}>📌</span>
                        : l.article && <button type="button" className="bd-link" disabled={busy} onClick={() => onOps([{ op: "assignArticle", item: l.item, seller: l.article!.seller, reference: l.article!.reference }])}>{t("bd.keep")}</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button type="button" className="ov-btn ov-btn--ghost" disabled={busy || !lines.some((l) => l.article)} onClick={keepAll}>{t("bd.keepAll")}</button>
          </>
        )}
      </section>
    );
  };
