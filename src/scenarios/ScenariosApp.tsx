/**
 * /scenarios: to-be designs from a template on top of the as-is, side by side
 * (darkfactory ADR 0036). Start one, copy it and change the copy on the pages
 * that design (boards, circuits, spaces), compare, keep the better one, go on
 * with the next round. Nothing here makes anything live: that is Configurations.
 */
import * as React from "react";
import { Link } from "gatsby";
// @ts-ignore: plain JS helpers
import { changeScenarios, readScenarios } from "../utils/scenarios";
// @ts-ignore
import { homeBoards } from "../utils/boards";
import { useT } from "../labels/i18n";
import { fnLabel, type Fn } from "../capture/model";
import { amount, costRows, euros, free, opening, rounds, spec, tally, toggle, type Change, type Comparison, type Labour, type Row, type Side, type Start } from "./model";

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
type TFn = (key: string, vars?: Record<string, unknown>) => string;

export const ScenariosApp: React.FC<{ home: { homeId: string } | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [data, setData] = React.useState<Comparison | null>(null);
  const [fns, setFns] = React.useState<Fn[]>([]);
  const [starting, setStarting] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [round, setRound] = React.useState(0);
  const now = React.useRef(homeId);
  now.current = homeId;

  const load = React.useCallback(async (pick?: (rows: Row[], was: string[]) => string[]) => {
    const r = (await readScenarios(homeId, "list")) as { scenarios: Row[] };
    if (now.current !== homeId) return;
    setRows(r.scenarios);
    setPicked((was) => (pick ? pick(r.scenarios, was) : opening(r.scenarios)));
    setRound((n) => n + 1);
  }, [homeId]);

  React.useEffect(() => {
    setRows(null); setData(null); setPicked([]); setError(""); setStarting(false);
    if (homeId) load().catch((e) => { setError(message(e)); setRows([]); });
  }, [homeId, load]);

  const key = picked.join(" ");
  React.useEffect(() => {
    if (!homeId || !key) { setData(null); return undefined; }
    let live = true;
    const [a, b] = key.split(" ");
    readScenarios(homeId, "compare", { a, ...(b ? { b } : {}), lang })
      .then((r: Comparison) => live && setData(r))
      .catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, key, lang, round]);
  // the words for what hangs in the rooms, once
  React.useEffect(() => {
    if (!homeId || !key || fns.length) return;
    homeBoards(homeId, key.split(" ")[0], { types: true, lang }).then((r: { types?: { functions?: Fn[] } }) => setFns(r.types?.functions ?? [])).catch(() => undefined);
  }, [homeId, key, lang, fns.length]);

  /** Ask core for a change; then read the list again, keeping what is picked unless told otherwise. */
  const act = async (op: string, args: Record<string, unknown>, pick?: (made: string, rows: Row[], was: string[]) => string[]): Promise<boolean> => {
    setBusy(true); setError("");
    try {
      const r = (await changeScenarios(homeId, op, args)) as { status: string; option?: string; problems?: string[] };
      if (r.status !== "ok") { setError(r.status === "conflict" ? t("bd.conflict") : (r.problems ?? []).join(" ") || r.status); return false; }
      await load((list, was) => (pick ? pick(r.option ?? "", list, was) : was));
      return true;
    } catch (e) { setError(message(e)); return false; } finally { setBusy(false); }
  };

  if (!home) return <p className="ov-dim">{t("bd.noHome")}</p>;
  if (rows === null) return <p className="ov-dim">…</p>;
  const sides = data?.sides.filter((s) => picked.includes(s.id)) ?? [];

  return (
    <div className="sc">
      {error && <p className="ov-err" role="alert">{error}</p>}
      {(starting || !rows.length) ? (
        <StartForm homeId={homeId} busy={busy} onCancel={rows.length ? () => setStarting(false) : undefined}
          onCreate={async (a) => { if (await act("create", { ...a, lang }, (made) => [made])) setStarting(false); }} />
      ) : (
        <button type="button" className="ov-btn ov-btn--primary sc-new" disabled={busy} onClick={() => setStarting(true)}>{t("sc.new")}</button>
      )}

      {rows.length > 0 && (
        <section className="sc-rounds" aria-label={t("sc.title")}>
          <p className="ov-dim sc-small">{t("sc.pick")}</p>
          {rounds(rows).map((g) => (
            <div key={g.key} className="sc-round">
              <h2 className="sc-h">{t("sc.round", { series: g.series, n: g.round })}</h2>
              <ul>
                {g.rows.map((r) => (
                  <li key={r.id} className={picked.includes(r.id) ? "is-on" : ""}>
                    <label>
                      <input type="checkbox" checked={picked.includes(r.id)} onChange={() => setPicked((p) => toggle(p, r.id, rows))} />
                      <strong>{r.letter}{r.round}</strong>
                      {r.from && <span className="ov-dim sc-small">{t("sc.from", { name: rows.find((x) => x.id === r.from)?.label ?? "?" })}</span>}
                      {r.status !== "open" && <span className="ov-chip">{t("sc.isLive")}</span>}
                      {r.verdict && <span className={`ov-chip sc-${r.verdict}`}>{t(`sc.${r.verdict}`)}</span>}
                      {r.behind && <span className="ov-chip sc-behind">{t("sc.behind")}</span>}
                      {r.note && <span className="sc-small">{r.note}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {picked.length > 0 && !sides.length && !error && <p className="ov-dim">…</p>}
      {sides.length > 0 && data && (
        <>
          <div className={`sc-sides sc-sides--${sides.length}`}>
            {sides.map((s) => <SideCard key={`${s.id} ${s.note ?? ""}`} s={s} t={t} lang={lang} busy={busy} smartHomeId={smartHomeId} act={act} />)}
          </div>
          {sides.length === 2 && (
            <section className="sc-panel">
              <h2 className="sc-h">{t("sc.differences", { a: sides[0].label, b: sides[1].label })}</h2>
              {data.differences.length ? <Changes list={data.differences} t={t} fns={fns} lang={lang} swap={sides[1].letter + sides[1].round} /> : <p className="ov-dim">{t("sc.same")}</p>}
            </section>
          )}
          <Costs sides={sides} t={t} lang={lang} fns={fns} busy={busy} onPrice={(k, n) => act("price", { key: k, amount: n })} />
          <div className={`sc-sides sc-sides--${sides.length}`}>
            {sides.map((s) => <Details key={s.id} s={s} t={t} lang={lang} fns={fns} busy={busy} act={act} />)}
          </div>
        </>
      )}
    </div>
  );
};

/* ------------------------------------------------------------ starting one -- */

const StartForm: React.FC<{ homeId: string; busy: boolean; onCreate: (a: Record<string, unknown>) => void; onCancel?: () => void }> = ({ homeId, busy, onCreate, onCancel }) => {
  const { t, lang } = useT();
  const [s, setS] = React.useState<Start | null>(null);
  const [error, setError] = React.useState("");
  const [asIs, setAsIs] = React.useState("");
  const [template, setTemplate] = React.useState("");
  const [room, setRoom] = React.useState("");
  const [outside, setOutside] = React.useState("rcd");
  const [areas, setAreas] = React.useState<string[]>([]);
  const [x, setX] = React.useState({ pump: false, gate: false, surge: true });
  React.useEffect(() => {
    let live = true;
    readScenarios(homeId, "start", { lang, ...(asIs ? { asIs } : {}) }).then((r: Start) => {
      if (!live) return;
      setS(r);
      setTemplate((was) => was || (r.templates.find((k) => k.id === "t4" && !k.locked) ?? r.templates.find((k) => !k.locked))?.id || "");
      setRoom((was) => (r.rooms.some((k) => k.id === was) ? was : ""));
      setAreas(r.outside.map((k) => k.id));
    }).catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, lang, asIs]);
  if (error) return <p className="ov-err" role="alert">{error}</p>;
  if (!s) return <p className="ov-dim">…</p>;
  const tpl = s.templates.find((k) => k.id === template);
  const radio = (v: string) => (
    <label key={v} className="sp-check"><input type="radio" name="sc-outside" checked={outside === v} onChange={() => setOutside(v)} />{t(`sc.outside.${v}`)}</label>
  );
  return (
    <form className="sc-panel sc-start" onSubmit={(e) => { e.preventDefault(); onCreate({ asIs: s.asIs.id, template, ...(room ? { room } : {}), outside, areas: outside === "none" ? [] : areas, ...x, ...(outside === "none" ? { pump: false, gate: false } : {}) }); }}>
      <h2 className="sc-h">{t("sc.startTitle")}</h2>
      {!s.templates.length ? <p className="ov-dim">{t("sc.noTemplates")}</p> : (
        <>
          <div className="sc-fields">
            <label className="sp-field"><span>{t("sc.asIs")}</span>
              <select className="inv-select" value={s.asIs.id} onChange={(e) => setAsIs(e.target.value)}>
                {!s.sources.some((k) => k.id === s.asIs.id) && <option value={s.asIs.id}>{t("bd.live", { v: s.asIs.version })}</option>}
                {s.sources.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
            <label className="sp-field"><span>{t("sc.template")}</span>
              <select className="inv-select" value={template} onChange={(e) => setTemplate(e.target.value)}>
                {s.templates.map((k) => <option key={k.id} value={k.id} disabled={k.locked}>{k.label}{k.locked ? ` (${t("bd.locked")})` : ""}</option>)}
              </select>
            </label>
            <label className="sp-field"><span>{t("sc.room")}</span>
              <select className="inv-select" value={room} onChange={(e) => setRoom(e.target.value)}>
                <option value="">{t("sc.roomLater")}</option>
                {s.rooms.map((k) => <option key={k.id} value={k.id}>{[k.code, k.within ? `${k.within} · ${k.label}` : k.label].filter(Boolean).join(" ")}</option>)}
              </select>
            </label>
          </div>
          {tpl && <p className="ov-dim sc-small">{t("sc.templateFacts", { circuits: tpl.circuits, rcds: tpl.rcds })}{!tpl.verified && <> <strong className="sc-warn">{t("sc.unverified")}</strong></>}</p>}
          {s.boards > 0 && <p className="sc-small sc-warn">{t("sc.hasBoards", { n: s.boards })}</p>}
          <fieldset><legend>{t("sc.outside")}</legend>
            <div className="sc-choices">{["rcd", "subboard", "none"].map(radio)}</div>
            {outside !== "none" && (
              <>
                {s.outside.length ? <p className="ov-dim sc-small">{t("sc.areas")}</p> : <p className="ov-dim sc-small">{t("sc.noAreas")}</p>}
                <div className="sc-choices">
                  {s.outside.map((k) => (
                    <label key={k.id} className="sp-check"><input type="checkbox" checked={areas.includes(k.id)}
                      onChange={() => setAreas((a) => (a.includes(k.id) ? a.filter((v) => v !== k.id) : [...a, k.id]))} />{k.label}</label>
                  ))}
                </div>
                <div className="sc-choices">
                  {(["pump", "gate"] as const).map((k) => <label key={k} className="sp-check"><input type="checkbox" checked={x[k]} onChange={() => setX({ ...x, [k]: !x[k] })} />{t(`sc.${k}`)}</label>)}
                </div>
              </>
            )}
          </fieldset>
          <label className="sp-check"><input type="checkbox" checked={x.surge} onChange={() => setX({ ...x, surge: !x.surge })} />{t("sc.surge")}</label>
          <div className="sc-actions">
            <button type="submit" className="ov-btn ov-btn--primary" disabled={busy || !template}>{busy ? "…" : t("sc.create")}</button>
            {onCancel && <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={onCancel}>{t("cc.cancel")}</button>}
          </div>
        </>
      )}
    </form>
  );
};

/* ---------------------------------------------------------------- one side -- */

type Act = (op: string, args: Record<string, unknown>, pick?: (made: string, rows: Row[], was: string[]) => string[]) => Promise<boolean>;

const SideCard: React.FC<{ s: Side; t: TFn; lang: string; busy: boolean; smartHomeId: string; act: Act }> = ({ s, t, lang, busy, smartHomeId, act }) => {
  const [note, setNote] = React.useState(s.note ?? "");
  const open = s.status === "open";
  const q = `?home=${encodeURIComponent(smartHomeId)}&option=${encodeURIComponent(s.id)}`;
  const decide = (verdict: string | null) => act("decide", { option: s.id, verdict, note });
  return (
    <section className="sc-panel" aria-label={s.label}>
      <h2 className="sc-h">{s.label}</h2>
      <p className="ov-dim sc-small">{t("sc.on", { name: s.asIs.label })}</p>
      {s.behind && (
        <p className="sc-callout">{t("sc.behindLong", { name: s.asIs.label })}{" "}
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => act("update", { option: s.id, baseVersion: s.version })}>{t("sc.update")}</button>
        </p>
      )}
      {s.notes.length > 0 && (
        <details className="sc-callout"><summary>{t("sc.notes", { n: s.notes.length })}</summary>
          <ul>{s.notes.map((n, i) => <li key={i}>{t(`sc.note.${n.code}`, { label: n.label, what: n.code === "both" ? factName(t, n.what) : n.what })}</li>)}</ul>
        </details>
      )}
      <dl className="sc-facts">
        <dt>{t("sc.cost")}</dt>
        <dd><strong>{euros(s.cost.total, lang)}</strong>{s.cost.missing > 0 && <span className="sc-warn sc-small"> {t("sc.missing", { n: s.cost.missing })}</span>}</dd>
        <dt>{t("sc.work")}</dt>
        <dd>{tally(s.work).map((g) => `${t(`sc.g.${g.group}`)} ${[g.added && `+${g.added}`, g.removed && `−${g.removed}`, g.changed && `~${g.changed}`].filter(Boolean).join(" ")}`).join(" · ") || t("sc.noWork")}</dd>
        <dt>{t("sc.rules")}</dt>
        <dd className={s.rules.errors ? "sc-bad" : s.rules.warnings ? "sc-warn" : ""}>{s.rules.errors || s.rules.warnings ? t("sc.findings", { e: s.rules.errors, w: s.rules.warnings }) : t("sc.noFindings")}</dd>
        <dt>{t("sc.fit")}</dt>
        <dd>{t("sc.free", { p: free(s.facts), used: s.facts.used, of: s.facts.modules })}</dd>
        <dt>{t("sc.wishes")}</dt>
        <dd>{s.wishes.total ? t("sc.wishesMet", { met: s.wishes.met, of: s.wishes.total }) + (s.wishes.open ? ` · ${t("sc.wishesOpen", { n: s.wishes.open })}` : "") : t("sc.noWishes")}</dd>
        <dt>{t("sc.size")}</dt>
        <dd>{t("sc.sizes", { ...s.facts })}</dd>
      </dl>
      {open && (
        <p className="sc-links"><span className="ov-dim">{t("sc.change")}</span>
          {[["/boards/", "bd.title"], ["/circuits/", "cc.title"], ["/spaces/", "sp.title"], ["/diagram/", "dg.title"]].map(([to, k]) => <Link key={to} to={`${to}${q}`}>{t(k)}</Link>)}
        </p>
      )}
      <div className="sc-actions">
        <button type="button" className="ov-btn" disabled={busy} onClick={() => act("copy", { option: s.id }, (made) => [s.id, made])}>{t("sc.variant")}</button>
        <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => act("copy", { option: s.id, next: true }, (made) => [made])}>{t("sc.next")}</button>
      </div>
      {open && (
        <form className="sc-decide" onSubmit={(e) => { e.preventDefault(); void decide(s.verdict); }}>
          <input className="ov-input" value={note} maxLength={500} placeholder={t("sc.why")} aria-label={t("sc.why")} onChange={(e) => setNote(e.target.value)} />
          {(["kept", "dropped"] as const).map((v) => (
            <button key={v} type="button" className={`ov-btn ov-btn--ghost${s.verdict === v ? ` sc-${v}` : ""}`} aria-pressed={s.verdict === v} disabled={busy}
              onClick={() => decide(s.verdict === v ? null : v)}>{t(v === "kept" ? "sc.keep" : "sc.drop")}</button>
          ))}
          {note !== (s.note ?? "") && <button type="submit" className="ov-btn ov-btn--ghost" disabled={busy}>{t("sc.saveNote")}</button>}
        </form>
      )}
      {open && s.verdict === "kept" && <p className="sc-small"><Link to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("bd.promote")}</Link></p>}
    </section>
  );
};

const factName = (t: TFn, k: string) => { const key = `sc.f.${k}`; const w = t(key); return w === key ? k : w; };

/** What comes, goes and changes, in words. swap names the side an addition is on. */
const Changes: React.FC<{ list: Change[]; t: TFn; fns: Fn[]; lang: "en" | "de" | "fr"; swap?: string }> = ({ list, t, fns, lang, swap }) => {
  const say = (k: string, v: unknown): string => {
    if (v === undefined || v === null || v === "") return "–";
    if (k === "outline" || k === "at") return "…";
    if (k === "type" && t(`bd.ct.${v}`) !== `bd.ct.${v}`) return t(`bd.ct.${v}`);
    if (k === "kind" && t(`bd.kind.${v}`) !== `bd.kind.${v}`) return t(`bd.kind.${v}`);
    if (k === "functions") return String(v).split(", ").map((c) => fnLabel(fns, c, lang)).join(", ");
    return `${v}${k === "rating" ? " A" : k === "section" ? " mm²" : k === "sensitivity" ? " mA" : ""}`;
  };
  return (
    <ul className="sc-changes">
      {list.map((c, i) => (
        <li key={i} className={`is-${c.change}`}>
          <span className="sc-mark" title={t(`sc.c.${c.change}`)}>{c.change === "added" ? "+" : c.change === "removed" ? "−" : "~"}</span>
          <span className="ov-dim sc-small">{t(`sc.g.${c.group}`)}</span> {c.label}
          {swap && c.change !== "changed" && <span className="ov-dim sc-small"> {t(c.change === "added" ? "sc.onlyIn" : "sc.notIn", { name: swap })}</span>}
          {c.fields && <span className="ov-dim sc-small"> {Object.entries(c.fields).map(([k, [a, b]]) => (k === "outline" || k === "at" ? t(`sc.f.${k}`) : `${factName(t, k)}: ${say(k, a)} → ${say(k, b)}`)).join("; ")}</span>}
        </li>
      ))}
    </ul>
  );
};

/* ------------------------------------------------------------------- costs -- */

const Costs: React.FC<{ sides: Side[]; t: TFn; lang: "en" | "de" | "fr"; fns: Fn[]; busy: boolean; onPrice: (key: string, n: number | null) => Promise<boolean> }> = ({ sides, t, lang, fns, busy, onPrice }) => {
  const list = costRows(sides);
  return (
    <section className="sc-panel">
      <h2 className="sc-h">{t("sc.costTitle")}</h2>
      <p className="ov-dim sc-small">{t("sc.costHint")}</p>
      <div className="ov-tablewrap">
        <table className="bd-table sc-costs">
          <thead><tr><th>{t("sc.item")}</th><th>{t("sc.price")}</th>{sides.map((s) => <th key={s.id}>{s.letter}{s.round}</th>)}</tr></thead>
          <tbody>
            {list.map((l) => (
              <tr key={l.key}>
                <td>{l.what.function ? fnLabel(fns, l.what.function, lang) : t(`sc.cls.${l.what.cls}`)} <span className="ov-dim">{spec(l.what)}</span>
                  {l.article && <div className="ov-dim sc-small">{l.article}</div>}</td>
                <td><Price key={`${l.price}`} value={l.price} name={l.key} t={t} busy={busy} onSave={(n) => onPrice(l.key, n)} /></td>
                {l.counts.map((n, i) => <td key={i}>{n ? <>{n}{l.price !== undefined && <span className="ov-dim"> · {euros(n * l.price, lang)}</span>}</> : "–"}</td>)}
              </tr>
            ))}
            <tr><td colSpan={2}>{t("sc.material")}</td>{sides.map((s) => <td key={s.id}>{euros(s.cost.material, lang)}{s.cost.missing > 0 && <span className="sc-warn sc-small"> {t("sc.missing", { n: s.cost.missing })}</span>}</td>)}</tr>
            <tr><td colSpan={2}>{t("sc.labour")}</td>{sides.map((s) => <td key={s.id}>{euros(s.cost.labour, lang)}</td>)}</tr>
            <tr className="sc-total"><td colSpan={2}>{t("sc.total")}</td>{sides.map((s) => <td key={s.id}>{euros(s.cost.total, lang)}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};

const Price: React.FC<{ value?: number; name: string; t: TFn; busy: boolean; onSave: (n: number | null) => Promise<boolean> }> = ({ value, name, t, busy, onSave }) => {
  const shown = value === undefined ? "" : String(value);
  const [text, setText] = React.useState(shown);
  const n = amount(text);
  const save = (typed: string) => { const v = amount(typed); if (typed !== shown && v !== undefined) void onSave(v); };
  return <input className={`ov-input sp-num${n === undefined ? " sc-invalid" : ""}`} inputMode="decimal" value={text} disabled={busy} placeholder="€" aria-label={`${t("sc.price")}: ${name}`} aria-invalid={n === undefined}
    onChange={(e) => setText(e.target.value)} onBlur={(e) => save(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />;
};

/* ----------------------------------------------------------------- details -- */

const Details: React.FC<{ s: Side; t: TFn; lang: "en" | "de" | "fr"; fns: Fn[]; busy: boolean; act: Act }> = ({ s, t, lang, fns, busy, act }) => {
  const open = s.status === "open";
  return (
    <section className="sc-panel">
      <h2 className="sc-h">{s.label}</h2>
      <h3>{t("sc.labour")}</h3>
      <LabourList key={JSON.stringify(s.labour)} s={s} t={t} lang={lang} busy={busy || !open} onSave={(lines) => act("labour", { option: s.id, lines })} />
      <h3>{t("sc.wishes")}</h3>
      {s.wishes.list.length ? (
        <ul className="sc-wishes">
          {s.wishes.list.map((w) => (
            <li key={w.id}><span>{w.text}</span>
              <select className="inv-select" value={w.met === null ? "" : w.met ? "yes" : "no"} disabled={busy || !open} aria-label={w.text}
                onChange={(e) => act("wish", { option: s.id, wish: w.id, met: e.target.value === "" ? null : e.target.value === "yes" })}>
                <option value="">{t("sc.w.ask")}</option><option value="yes">{t("sc.w.yes")}</option><option value="no">{t("sc.w.no")}</option>
              </select>
            </li>
          ))}
        </ul>
      ) : <p className="ov-dim sc-small">{t("sc.noWishesLong")}</p>}
      <details><summary>{t("sc.rules")} ({s.rules.list.length})</summary>
        <p className="ov-dim sc-small">{t("sc.rulesHint")}</p>
        <ul className="sc-changes">{s.rules.list.map((f, i) => <li key={i} className={f.severity === "error" ? "sc-bad" : f.severity === "warning" ? "sc-warn" : ""}>{f.message}</li>)}</ul>
      </details>
      <details><summary>{t("sc.work")} ({s.work.length})</summary><Changes list={s.work} t={t} fns={fns} lang={lang} /></details>
    </section>
  );
};

const LabourList: React.FC<{ s: Side; t: TFn; lang: string; busy: boolean; onSave: (l: Labour[]) => Promise<boolean> }> = ({ s, t, lang, busy, onSave }) => {
  const [label, setLabel] = React.useState("");
  const [sum, setSum] = React.useState("");
  const n = amount(sum);
  return (
    <>
      <ul className="sc-labour">
        {s.labour.map((l, i) => (
          <li key={i}><span>{l.label}</span><span>{euros(l.amount, lang)}</span>
            <button type="button" className="cc-x" disabled={busy} aria-label={`${t("sc.remove")}: ${l.label}`} onClick={() => onSave(s.labour.filter((_, j) => j !== i))}>×</button></li>
        ))}
      </ul>
      <form className="sc-decide" onSubmit={(e) => { e.preventDefault(); if (label.trim() && typeof n === "number") void onSave([...s.labour, { label: label.trim(), amount: n }]); }}>
        <input className="ov-input" value={label} maxLength={80} placeholder={t("sc.labourName")} aria-label={t("sc.labourName")} disabled={busy} onChange={(e) => setLabel(e.target.value)} />
        <input className={`ov-input sp-num${n === undefined ? " sc-invalid" : ""}`} inputMode="decimal" value={sum} placeholder="€" aria-label="€" disabled={busy} onChange={(e) => setSum(e.target.value)} />
        <button type="submit" className="ov-btn ov-btn--ghost" disabled={busy || !label.trim() || typeof n !== "number"}>{t("sc.add")}</button>
      </form>
    </>
  );
};
