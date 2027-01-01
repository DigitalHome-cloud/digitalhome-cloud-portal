/**
 * A home's spaces (darkfactory ADR 0025): the site, its buildings and outdoor
 * areas, their levels and rooms, as an outline with a form, and an optional
 * plan per level. The rules come from the DHC ontology, the same ones
 * claude.ai's spatial tools follow. Every change is saved into a planning
 * option (a new one from the live configuration on the first change); it
 * reaches the home's twin when the option is promoted on Configurations.
 */
import * as React from "react";
import { Link } from "gatsby";
import { configurations } from "../utils/homeConfig";
import { startWith } from "../utils/sources";
import { changeHomeSpaces, homeSpaces, importHomeCadastre } from "../utils/spaces";
import { useT } from "../labels/i18n";
import {
  fieldValue, find, flatten, guideLevels, guideOps, isOutbuilding, long, nameOf, numbered, classOf, offered, roomTypes, short, siblings, targets,
  type Guide, type Op, type Rules, type SpaceNode, type Tree,
} from "./model";
import { CadastrePanel } from "./CadastrePanel";
import { hasCadastre } from "./cadastre";
import { PlanView } from "./PlanView";

interface Here { homeId: string; orgId: string; role?: string }
interface Source { id: string; name: string; option: boolean; scenario?: boolean }
interface Loaded { id: string; kind: string; version: string; tree: Tree }

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const ICON: Record<string, string> = { site: "⌂", building: "▦", outdoor: "❀", level: "≡", room: "□", zone: "◌" };

export const SpacesApp: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [rules, setRules] = React.useState<Rules | null>(null);
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [data, setData] = React.useState<Loaded | null>(null);
  const [sel, setSel] = React.useState("");
  const [tab, setTab] = React.useState<"outline" | "plan" | "cadastre">("outline");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [problems, setProblems] = React.useState<string[]>([]);
  const [saved, setSaved] = React.useState<{ option: string; version: string } | null>(null);

  const loadSources = React.useCallback(async (pick?: string) => {
    const c = (await configurations(homeId)) as { live?: string; versions?: Array<{ id: string; version?: string }>; options?: Array<{ id: string; label?: string; status?: string; scenario?: unknown }> };
    const list: Source[] = [];
    if (c?.live) list.push({ id: c.live, name: t("sp.live", { v: c.versions?.find((v) => v.id === c.live)?.version ?? "" }), option: false });
    for (const o of c?.options ?? []) if (o.status === "open") list.push({ id: o.id, name: t("sp.option", { name: o.label || o.id }), option: true, scenario: !!o.scenario });
    setSources(list);
    // the newest open option is where the work is; the live version otherwise
    setSource(pick ?? startWith(list));
    if (!list.length) {
      // nothing yet: the guide starts the home; its first change makes the configuration
      const r = (await homeSpaces(homeId, null, true)) as Loaded & { rules?: Rules };
      if (r.rules) setRules(r.rules);
      setData({ id: "", kind: "none", version: "", tree: r.tree });
    }
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId) return;
    setSources(null); setData(null); setSel(""); setError(""); setProblems([]); setSaved(null);
    loadSources().catch((e) => { setError(message(e)); setSources([]); });
  }, [homeId, loadSources]);

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setData(null); setProblems([]);
    homeSpaces(homeId, source, !rules).then((r: Loaded & { rules?: Rules }) => {
      if (!live) return;
      if (r.rules) setRules(r.rules);
      setData({ id: r.id, kind: r.kind, version: r.version, tree: r.tree });
    }).catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, source]); // eslint-disable-line react-hooks/exhaustive-deps

  const editable = data?.kind === "option";
  const tree = data?.tree ?? null;
  const all = React.useMemo(() => flatten(tree), [tree]);
  const picked = sel ? find(tree, sel)?.n ?? null : null;
  // the guide is for a home with nothing yet: no building, and no option being worked on
  const noHouse = !!data && !all.some((x) => x.n.kind === "building") && !sources?.some((x) => x.option);

  /** Send ops: into the open option, or into a new one made from the live configuration. */
  const apply = (ops: Op[], label?: string) => (ops.length ? save(label, (into) => changeHomeSpaces(homeId, { ...into, ops })) : Promise.resolve(null));
  const save = async (label: string | undefined, send: (into: object) => Promise<any>): Promise<Record<string, string> | null> => {
    if (!data) return null;
    setBusy(true); setError(""); setProblems([]);
    try {
      const r = await send(editable ? { option: data.id, baseVersion: Number(data.version) } : { label: label ?? t("sp.newOption") });
      if (r.status === "ok") {
        if (!editable) await loadSources(r.option || undefined);   // the new option (or the first version) is now the one shown
        if (r.option) {
          setData({ id: r.option, kind: "option", version: String(r.version), tree: r.tree });
          setSaved({ option: sources?.find((x) => x.id === r.option)?.name ?? r.option, version: String(r.version) });
        }
        setBusy(false);
        return r.refs ?? {};
      }
      if (r.status === "conflict") {
        setError(t("sp.conflict"));
        setData({ id: r.option, kind: "option", version: String(r.version), tree: r.tree });
      } else setProblems(r.problems ?? []);
    } catch (e) { setError(message(e)); }
    setBusy(false);
    return null;
  };

  if (!home) return <p className="ov-dim">{t("sp.noHome")}</p>;
  if (sources === null) return <p className="ov-dim">…</p>;

  return (
    <div className="sp">
      <div className="sp-bar">
        {sources.length > 0 && (
          <label className="sp-field">
            <span>{t("sp.source")}</span>
            <select className="inv-select" value={source} disabled={busy} onChange={(e) => { setSource(e.target.value); setSel(""); }}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        <div className="sp-tabs" role="tablist">
          {(["outline", "plan", ...(hasCadastre(smartHomeId) && !noHouse ? ["cadastre" as const] : [])] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`ov-btn ${tab === k ? "ov-btn--primary" : "ov-btn--ghost"}`} onClick={() => setTab(k)}>
              {t(`sp.tab.${k}`)}
            </button>
          ))}
        </div>
        {data && data.kind !== "none" && <span className="ov-dim sp-state">{editable ? t("sp.editing") : t("sp.readOnly")}</span>}
        {data && !noHouse && <Link className="ov-btn ov-btn--ghost" to={`/walks/?home=${encodeURIComponent(smartHomeId)}${editable ? `&from=${encodeURIComponent(data.id)}` : ""}`}>📱 {t("cw.record")}</Link>}
        {editable && <Link className="ov-btn ov-btn--ghost" to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("sp.promote")}</Link>}
        {busy ? <span className="ov-dim">{t("sp.saving")}</span>
          : saved && saved.version === data?.version && <span className="sp-saved">✓ {t("sp.saved", { v: saved.version })}</span>}
      </div>

      {!sources.length && <p className="ov-dim">{t("sp.noConfig")}</p>}
      {error && <p className="ov-err">{error}</p>}
      {problems.length > 0 && <ul className="ov-err sp-problems">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}

      {data && tree?.suggestions.map((s, i) => (
        <div key={i} className="sp-suggest">
          <span>{s.say}</span>
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => apply(s.ops, t("sp.newOption"))}>{t("sp.apply")}</button>
        </div>
      ))}

      {data && noHouse && (
        <GuidePanel rules={rules} tree={tree} lang={lang} t={t} busy={busy} homeName={tree?.site?.label || smartHomeId}
          onDone={(g) => { apply(guideOps(g, tree, rules, lang), t("sp.guide.option")); }} />
      )}

      {data && !noHouse && tab === "outline" && (
        <div className="sp-main">
          <Outline all={all} rules={rules} tree={tree!} lang={lang} t={t} sel={sel} setSel={setSel} busy={busy}
            onAdd={async (parent, cls, label) => { const refs = await apply([{ op: "add", ...(parent ? { parent: parent.iri } : {}), cls, label, ref: "new" }]); if (refs?.new) setSel(refs.new); }}
          />
          {picked ? (
            <SpaceForm key={picked.iri + data.version} n={picked} rules={rules} tree={tree!} lang={lang} t={t} busy={busy} homeId={homeId}
              onOps={(ops) => apply(ops)} onRemoved={() => setSel("")} />
          ) : <aside className="sp-form ov-dim">{t("sp.pick")}</aside>}
        </div>
      )}

      {data && !noHouse && tab === "plan" && (
        <PlanView all={all} parcels={tree?.parcels} t={t} busy={busy} sel={sel} setSel={setSel}
          onOps={(ops) => apply(ops)} />
      )}

      {data && tree && !noHouse && tab === "cadastre" && hasCadastre(smartHomeId) && (
        <CadastrePanel key={homeId} homeId={homeId} version={data.id} tree={tree} buildings={all.filter((x) => x.n.kind === "building").map((x) => x.n)}
          rules={rules} lang={lang} t={t} busy={busy}
          onTake={async (pick) => {
            const done = await save(t("sp.newOption"), (into) => importHomeCadastre(homeId, { ...into, pick }));
            if (done && tree.site) { setSel(tree.site.iri); setTab("plan"); }      // the site plan shows them
          }} />
      )}
    </div>
  );
};

type TFn = (key: string, vars?: Record<string, unknown>) => string;

/* -- the outline ---------------------------------------------------------- */

const Outline: React.FC<{
  all: ReturnType<typeof flatten>; rules: Rules | null; tree: Tree; lang: "en" | "de" | "fr"; t: TFn; sel: string; busy: boolean;
  setSel: (iri: string) => void; onAdd: (parent: SpaceNode | null, cls: string, label: string) => void;
}> = ({ all, rules, tree, lang, t, sel, setSel, busy, onAdd }) => {
  const [adding, setAdding] = React.useState<string | null>(null);   // the parent's iri, "" for the top
  const [cls, setCls] = React.useState("");
  const [name, setName] = React.useState("");
  const parent = adding ? find(tree, adding)?.n ?? null : null;
  const choices = adding === null ? [] : offered(rules, tree, parent, lang);
  const open = (iri: string) => { setAdding(iri); setCls(""); setName(""); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = cls || choices[0]?.cls;
    if (!c) return;
    onAdd(parent, c, name.trim() || nameOf(rules, c, lang));
    setAdding(null);
  };
  const addForm = (
    <form className="sp-add" onSubmit={submit}>
      <select className="inv-select" value={cls} onChange={(e) => setCls(e.target.value)} autoFocus>
        {choices.map((c) => <option key={c.cls} value={c.cls}>{c.name}</option>)}
      </select>
      <input className="ov-input" placeholder={nameOf(rules, cls || choices[0]?.cls || "", lang)} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      <button type="submit" className="ov-btn ov-btn--primary" disabled={busy || !choices.length}>{t("sp.add")}</button>
      <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setAdding(null)}>{t("sp.cancel")}</button>
    </form>
  );
  return (
    <div className="sp-outline" role="tree">
      {all.map(({ n, depth }) => {
        const area = n.fields["dhc:floorAreaM2"];
        const lvl = n.fields["dhc:levelNumber"];
        const may = rules?.under[n.kind]?.length;
        return (
          <React.Fragment key={n.iri}>
            <div role="treeitem" aria-selected={sel === n.iri} className={`sp-row sp-row--${n.kind} ${sel === n.iri ? "is-sel" : ""}`} style={{ paddingLeft: `${0.6 + depth * 1.2}rem` }}>
              <button type="button" className="sp-row__main" onClick={() => setSel(n.iri)}>
                <span className="sp-row__icon" aria-hidden>{ICON[n.kind]}</span>
                {n.code && <span className="sp-code">{n.code}</span>}
                <span className="sp-row__name">{n.label || nameOf(rules, n.cls, lang)}</span>
                <span className="ov-chip sp-chip" title={n.cls}>{nameOf(rules, n.cls, lang)}</span>
                {lvl !== undefined && <span className="ov-dim sp-fact">{t("sp.levelNo", { n: lvl })}</span>}
                {area !== undefined && <span className="ov-dim sp-fact">{area} m²</span>}
                {n.plan && <span className="ov-dim sp-fact" title={t("sp.drawn")}>◱</span>}
                {n.located.length > 0 && <span className="ov-dim sp-fact" title={t("sp.contains", { n: n.located.length })}>⚡{n.located.length}</span>}
              </button>
              {may ? (
                <button type="button" className="sp-row__add" title={t("sp.addIn", { name: n.label })} aria-label={t("sp.addIn", { name: n.label })} disabled={busy} onClick={() => open(n.iri)}>+</button>
              ) : null}
            </div>
            {adding === n.iri && <div style={{ paddingLeft: `${1.8 + depth * 1.2}rem` }}>{addForm}</div>}
          </React.Fragment>
        );
      })}
      {tree.loose.length > 0 && <p className="ov-dim sp-note">{t("sp.loose", { n: tree.loose.length })}</p>}
      <div className="sp-outline__foot">
        {!tree.site && <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => open("")}>{t("sp.addHome")}</button>}
      </div>
      {adding === "" && addForm}
    </div>
  );
};

/* -- the form of one space ------------------------------------------------ */

const SpaceForm: React.FC<{
  n: SpaceNode; rules: Rules | null; tree: Tree; lang: "en" | "de" | "fr"; t: TFn; busy: boolean; homeId: string;
  onOps: (ops: Op[]) => Promise<unknown>; onRemoved: () => void;
}> = ({ n, rules, tree, lang, t, busy, homeId, onOps, onRemoved }) => {
  const [label, setLabel] = React.useState(n.label);
  const [bad, setBad] = React.useState("");
  const fields = (classOf(rules, n.cls)?.fields ?? []).filter((f) => !f.plan);
  const where = targets(rules, tree, n);
  const parent = find(tree, n.iri)?.parent ?? null;
  const blocked = n.children.length ? t("sp.holdsSpaces", { n: n.children.length }) : n.located.length ? t("sp.holdsThings", { n: n.located.length }) : "";
  const setField = (iri: string, raw: string | boolean) => {
    const f = fields.find((x) => x.iri === iri)!;
    try { setBad(""); onOps([{ op: "set", iri: n.iri, fields: { [short(iri)]: fieldValue(f, raw) } }]); } catch { setBad(t("sp.badNumber", { v: String(raw) })); }
  };

  return (
    <aside className="sp-form">
      <h3>{ICON[n.kind]} {numbered(n.code, n.label || nameOf(rules, n.cls, lang))}</h3>
      <label className="sp-field">
        <span>{t("sp.name")}</span>
        <input className="ov-input" value={label} maxLength={80} disabled={busy} onChange={(e) => setLabel(e.target.value)}
          onBlur={() => label.trim() && label.trim() !== n.label && onOps([{ op: "rename", iri: n.iri, label: label.trim() }])}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      </label>
      {n.code ? (
        <label className="sp-field">
          <span>{t("sp.code")}</span>
          <input key={n.code} className="ov-input" defaultValue={n.code} maxLength={8} disabled={busy}
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== n.code) void onOps([{ op: "number", iri: n.iri, code: v }]); else e.target.value = n.code!; }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          <span className="ov-dim">{t("sp.codeHow")}</span>
        </label>
      ) : ["room", "zone"].includes(n.kind) && <p className="ov-dim sp-note">{t("sp.noCode")}</p>}
      <label className="sp-field">
        <span>{t("sp.type")}</span>
        <select className="inv-select" value={n.cls} disabled={busy} onChange={(e) => onOps([{ op: "retype", iri: n.iri, cls: e.target.value }])}>
          {siblings(rules, n, lang).map((c) => <option key={c.cls} value={c.cls}>{c.name}</option>)}
          {!siblings(rules, n, lang).some((c) => c.cls === n.cls) && <option value={n.cls}>{n.cls}</option>}
        </select>
      </label>
      {n.kind !== "site" && where.length > 0 && (
        <label className="sp-field">
          <span>{t("sp.in")}</span>
          <select className="inv-select" value={parent?.iri ?? ""} disabled={busy} onChange={(e) => e.target.value && onOps([{ op: "move", iri: n.iri, parent: e.target.value }])}>
            {!parent && <option value="">{t("sp.nowhere")}</option>}
            {where.map((p) => <option key={p.iri} value={p.iri}>{p.label || nameOf(rules, p.cls, lang)}</option>)}
          </select>
        </label>
      )}
      {n.kind === "zone" && <p className="ov-dim sp-note">{t("sp.zone.what")}</p>}
      {n.kind === "zone" && parent?.kind === "level" && parent.children.some((c) => c.kind === "room") && (
        <fieldset className="sp-spans">
          <legend>{t("sp.zone.spans")}</legend>
          {parent.children.filter((c) => c.kind === "room").map((r) => (
            <label key={r.iri} className="sp-check">
              <input type="checkbox" checked={n.spans?.includes(r.iri) ?? false} disabled={busy}
                onChange={(e) => onOps([{ op: "span", iri: n.iri, rooms: e.target.checked ? [...(n.spans ?? []), r.iri] : (n.spans ?? []).filter((x) => x !== r.iri) }])} /> {r.label || nameOf(rules, r.cls, lang)}
            </label>
          ))}
        </fieldset>
      )}
      {n.kind === "zone" && (parent?.kind === "room" || parent?.kind === "level") && (
        <label className="sp-field">
          <span>{t("sp.zone.toRoom")}</span>
          <select className="inv-select" value="" disabled={busy} onChange={(e) => e.target.value && onOps([{ op: "retype", iri: n.iri, cls: e.target.value }])}>
            <option value="">{t("sp.zone.toRoomPick")}</option>
            {roomTypes(rules, lang).map((c) => <option key={c.cls} value={c.cls}>{c.name}</option>)}
          </select>
          <span className="ov-dim">{t("sp.zone.toRoomHow")}</span>
        </label>
      )}
      {n.proLevel && <p className="ov-dim sp-note">{t("sp.proLevel", { level: n.proLevel })}</p>}
      {fields.map((f) => {
        const v = n.fields[short(f.iri)];
        return f.type === "boolean" ? (
          <label key={f.iri} className="sp-check">
            <input type="checkbox" checked={v === true} disabled={busy} onChange={(e) => setField(f.iri, e.target.checked)} /> {f.label[lang]}
          </label>
        ) : (
          <label key={f.iri} className="sp-field">
            <span>{f.label[lang]}</span>
            <input className="ov-input" defaultValue={v === undefined ? "" : String(v)} disabled={busy}
              inputMode={f.type === "string" ? "text" : "decimal"}
              onBlur={(e) => e.target.value !== (v === undefined ? "" : String(v)) && setField(f.iri, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          </label>
        );
      })}
      {bad && <p className="ov-err">{bad}</p>}
      {n.located.length > 0 && (
        <div className="sp-located">
          <h4>{t("sp.located", { n: n.located.length })}</h4>
          <ul>
            {n.located.slice(0, 40).map((l) => (
              <li key={l.iri}><Link to={`/id/?h=${encodeURIComponent(homeId)}&i=${encodeURIComponent(l.id)}`}>{l.label || l.id}</Link> <span className="ov-dim">{l.types[0] ?? ""}</span></li>
            ))}
          </ul>
          {n.located.length > 40 && <p className="ov-dim">{t("sp.more", { n: n.located.length - 40 })}</p>}
        </div>
      )}
      <div className="sp-form__foot">
        <button type="button" className="ov-btn ov-btn--ghost sp-remove" disabled={busy || !!blocked} title={blocked || undefined}
          onClick={async () => { await onOps([{ op: "remove", iri: n.iri }]); onRemoved(); }}>
          {t("sp.remove")}
        </button>
        {blocked && <span className="ov-dim">{blocked}</span>}
      </div>
    </aside>
  );
};

/* -- the first-time guide ------------------------------------------------- */

const GuidePanel: React.FC<{
  rules: Rules | null; tree: Tree | null; lang: "en" | "de" | "fr"; t: TFn; busy: boolean; homeName: string;
  onDone: (g: Guide) => void;
}> = ({ rules, tree, lang, t, busy, homeName, onDone }) => {
  const ofKind = (k: string) => (rules ? Object.entries(rules.classes).filter(([, c]) => c.kind === k).map(([iri]) => short(iri))
    .sort((a, b) => nameOf(rules, a, lang).localeCompare(nameOf(rules, b, lang), lang)) : []);
  const buildings = ofKind("building"), rooms = ofKind("room"), outdoor = ofKind("outdoor");
  const houses = buildings.filter((b) => !isOutbuilding(rules, b)), outbuildings = buildings.filter((b) => isOutbuilding(rules, b) && long(b) !== long("dhc:Outbuilding"));
  const names = { basement: t("sp.lvl.basement"), ground: t("sp.lvl.ground"), upper: (n: number) => t("sp.lvl.upper", { n }), attic: t("sp.lvl.attic") };
  const [above, setAbove] = React.useState(2);
  const [basement, setBasement] = React.useState(false);
  const [attic, setAttic] = React.useState(false);
  const [g, setG] = React.useState<Guide>(() => ({ home: homeName, house: houses[0] ?? "dhc:DetachedHouse", building: "", levels: guideLevels(2, false, false, names), outbuildings: [], outdoor: [] }));
  const relevel = (a: number, b: boolean, c: boolean) => { setAbove(a); setBasement(b); setAttic(c); setG((x) => ({ ...x, levels: guideLevels(a, b, c, names, x.levels) })); };
  const room = (li: number, fn: (r: string[]) => string[]) => setG((x) => ({ ...x, levels: x.levels.map((l, i) => (i === li ? { ...l, rooms: fn(l.rooms) } : l)) }));
  const count = g.levels.reduce((s, l) => s + l.rooms.length, 0);

  return (
    <section className="sp-guide">
      <h3>{t("sp.guide.title")}</h3>
      <p className="ov-dim">{t("sp.guide.intro")}</p>
      <ol className="sp-guide__steps">
        <li>
          <span className="sp-guide__q">{t("sp.guide.house")}</span>
          <div className="sp-chips">
            {houses.map((h) => (
              <button key={h} type="button" className={`ov-chip ${g.house === h ? "is-on" : ""}`} onClick={() => setG({ ...g, house: h })}>{nameOf(rules, h, lang)}</button>
            ))}
          </div>
          {!tree?.site && (
            <label className="sp-field"><span>{t("sp.guide.home")}</span>
              <input className="ov-input" value={g.home} maxLength={80} onChange={(e) => setG({ ...g, home: e.target.value })} /></label>
          )}
        </li>
        <li>
          <span className="sp-guide__q">{t("sp.guide.levels")}</span>
          <div className="sp-bar">
            <label className="sp-field"><span>{t("sp.guide.above")}</span>
              <input className="ov-input sp-num" type="number" min={1} max={8} value={above} onChange={(e) => relevel(Math.max(1, Math.min(8, Number(e.target.value) || 1)), basement, attic)} /></label>
            <label className="sp-check"><input type="checkbox" checked={basement} onChange={(e) => relevel(above, e.target.checked, attic)} /> {t("sp.guide.basement")}</label>
            <label className="sp-check"><input type="checkbox" checked={attic} onChange={(e) => relevel(above, basement, e.target.checked)} /> {t("sp.guide.attic")}</label>
          </div>
        </li>
        <li>
          <span className="sp-guide__q">{t("sp.guide.rooms")}</span>
          {g.levels.map((l, li) => (
            <div key={l.key} className="sp-guide__level">
              <strong>{l.label}</strong>
              <div className="sp-chips">
                {l.rooms.map((r, ri) => (
                  <button key={ri} type="button" className="ov-chip is-on" title={t("sp.guide.drop")} onClick={() => room(li, (rs) => rs.filter((_, k) => k !== ri))}>{nameOf(rules, r, lang)} ×</button>
                ))}
                <select className="inv-select sp-guide__pick" value="" onChange={(e) => e.target.value && room(li, (rs) => [...rs, e.target.value])}>
                  <option value="">{t("sp.guide.addRoom")}</option>
                  {rooms.map((r) => <option key={r} value={r}>{nameOf(rules, r, lang)}</option>)}
                </select>
              </div>
            </div>
          ))}
        </li>
        <li>
          <span className="sp-guide__q">{t("sp.guide.outbuildings")}</span>
          <div className="sp-chips">
            {outbuildings.map((o) => {
              const on = g.outbuildings.includes(o);
              return <button key={o} type="button" className={`ov-chip ${on ? "is-on" : ""}`} onClick={() => setG({ ...g, outbuildings: on ? g.outbuildings.filter((x) => x !== o) : [...g.outbuildings, o] })}>{nameOf(rules, o, lang)}</button>;
            })}
          </div>
        </li>
        <li>
          <span className="sp-guide__q">{t("sp.guide.outdoor")}</span>
          <div className="sp-chips">
            {outdoor.map((o) => {
              const on = g.outdoor.includes(o);
              return <button key={o} type="button" className={`ov-chip ${on ? "is-on" : ""}`} onClick={() => setG({ ...g, outdoor: on ? g.outdoor.filter((x) => x !== o) : [...g.outdoor, o] })}>{nameOf(rules, o, lang)}</button>;
            })}
          </div>
        </li>
      </ol>
      <div className="sp-bar">
        <button type="button" className="ov-btn ov-btn--primary" disabled={busy || !rules} onClick={() => onDone(g)}>
          {t("sp.guide.make", { levels: g.levels.length, rooms: count })}
        </button>
      </div>
    </section>
  );
};
