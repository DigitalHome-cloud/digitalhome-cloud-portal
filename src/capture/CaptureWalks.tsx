/**
 * A home's walks (darkfactory ADR 0029), on their own page: a walkthrough is
 * a way to enter what is there, at any step of the loop. "Record on phone"
 * makes a link for one home and shows it once, as a QR code; the walks so
 * far, with the handed-in ones as the inbox claude.ai picks up; a walk's
 * entries, photos and comments; withdraw a link, comment, send a walk back
 * to the phone or close it.
 */
import * as React from "react";
import { useT } from "../labels/i18n";
// @ts-ignore — plain JS helpers
import { commentWalk, createWalk, setWalkStatus, walk as readWalk, walkFile, walkThumb, walks as listWalks, withdrawWalk } from "../utils/capture";
// @ts-ignore
import { homeBoards } from "../utils/boards";
// @ts-ignore
import { homeSpaces } from "../utils/spaces";
import { flatten, numbered, type Tree } from "../spaces/model";
// @ts-ignore
import { qrSvg } from "../utils/nfc";
// @ts-ignore
import { configurations } from "../utils/homeConfig";
import { fnLabel, localised, titleOf, type Comment, type Entry, type Fn, type Walk } from "./model";

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "");
const HOURS = [4, 12, 24, 72];
/** The steps of the Overview's loop. */
const STAGES = ["observe", "design", "build", "run"];
/** Who wrote it: claude.ai, or a person (whose id is not shown). */
const whoOf = (by: string) => (by.startsWith("claude:") ? "claude.ai" : "");

export const CaptureWalks: React.FC<{
  homeId: string; /** The step it was started from, chosen first. */ stage?: string; /** The open option whose rooms it uses. */ from?: string;
}> = ({ homeId, stage = "", from = "" }) => {
  const { t, lang } = useT();
  const [list, setList] = React.useState<Walk[] | null>(null);
  const [error, setError] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [step, setStep] = React.useState(STAGES.includes(stage) ? stage : "observe");
  const [hours, setHours] = React.useState(12);
  const [source, setSource] = React.useState("");
  const [sources, setSources] = React.useState<Array<{ id: string; label: string }>>([]);
  const [made, setMade] = React.useState<{ walk: Walk; url: string; svg: string } | null>(null);
  const [open, setOpen] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setList(((await listWalks(homeId)) as { walks: Walk[] }).walks);
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [homeId]);
  React.useEffect(() => { setList(null); setMade(null); setOpen(""); void load(); }, [load]);
  React.useEffect(() => {
    setSource("");
    configurations(homeId)
      .then((c: { options?: Array<{ id: string; label?: string; status?: string; scenario?: unknown }> }) => {
        const open = (c?.options ?? []).filter((o) => o.status === "open" && !o.scenario).map((o) => ({ id: o.id, label: o.label || o.id }));
        setSources(open);
        if (open.some((o) => o.id === from)) setSource(from);
      })
      .catch(() => setSources([]));
  }, [homeId, from]);

  const create = async () => {
    setBusy(true); setError("");
    try {
      const r = (await createWalk(homeId, { label: label.trim() || `${t(`cw.stage.${step}`)} · ${new Date().toLocaleDateString(lang)}`, stage: step, hours, source: source || undefined })) as { walk: Walk; url: string };
      const url = localised(r.url, lang);
      setMade({ walk: r.walk, url, svg: await qrSvg(url) });
      setLabel("");
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (id: string) => {
    setBusy(true);
    try {
      await withdrawWalk(homeId, id);
      if (made?.walk.id === id) setMade(null);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const expired = (w: Walk) => Date.parse(w.expiresAt) < Date.now();
  const linkState = (w: Walk) => (w.withdrawn ? t("cw.withdrawn") : expired(w) ? t("cw.expired") : t("cw.until", { when: when(w.expiresAt) }));
  const inbox = (list ?? []).filter((w) => w.status === "submitted");

  return (
    <section className="cw">
      <h2 className="hc-h">{t("cw.title")}</h2>
      <p className="ov-page-sub">{t("cw.intro")}</p>
      <div className="cw-form">
        <select value={step} onChange={(e) => setStep(e.target.value)} aria-label={t("cw.step")}>
          {STAGES.map((s) => <option key={s} value={s}>{t(`cw.stage.${s}`)}</option>)}
        </select>
        <input value={label} maxLength={80} placeholder={t("cw.labelHint")} onChange={(e) => setLabel(e.target.value)} aria-label={t("cw.label")} />
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label={t("cw.hours")}>
          {HOURS.map((h) => <option key={h} value={h}>{t("cw.forHours", { n: h })}</option>)}
        </select>
        {sources.length > 0 && (
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label={t("cw.source")}>
            <option value="">{t("cw.sourceAuto")}</option>
            <option value="live">{t("cw.sourceLive")}</option>
            {sources.map((o) => <option key={o.id} value={o.id}>{t("cw.sourceOption", { name: o.label, id: o.id.slice(homeId.length + 1) })}</option>)}
          </select>
        )}
        <button type="button" className="ov-btn ov-btn--primary" disabled={busy} onClick={() => void create()}>📱 {t("cw.record")}</button>
      </div>
      <p className="ov-dim">{t(`cw.asks.${step}`)}</p>
      {error && <p className="ov-err">{error}</p>}

      {made && (
        <div className="cw-qr">
          <div className="cw-qr-code" dangerouslySetInnerHTML={{ __html: made.svg }} />
          <div className="cw-qr-text">
            <strong>{made.walk.label}</strong>
            <span>{t("cw.scanThis")}</span>
            <span className="ov-dim">{t("cw.onceOnly", { when: when(made.walk.expiresAt) })}</span>
            <span className="cw-url">{made.url}</span>
            <div className="cw-form">
              <a className="ov-btn ov-btn--primary" href={made.url} target="_blank" rel="noreferrer">{t("cw.openHere")}</a>
              <button type="button" className="ov-btn ov-btn--ghost" onClick={() => void navigator.clipboard?.writeText(made.url)}>{t("cw.copy")}</button>
              <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setMade(null)}>{t("cw.hide")}</button>
            </div>
          </div>
        </div>
      )}

      {inbox.length > 0 && <p className="hc-promoted">{t("cw.inbox", { n: inbox.length })}</p>}

      {list === null ? (
        !error && <p className="ov-page-sub">{t("cap.loading")}</p>
      ) : !list.length ? (
        <p className="ov-page-sub">{t("cw.none")}</p>
      ) : (
        <div className="ov-tablewrap">
          <table className="ov-table">
            <thead>
              <tr>
                <th>{t("cw.walk")}</th>
                <th>{t("homeConfig.status", { defaultValue: "Status" })}</th>
                <th>{t("cw.things")}</th>
                <th className="cw-hide-s">{t("cw.link")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((w) => (
                <React.Fragment key={w.id}>
                  <tr>
                    <td>
                      {w.label}
                      <small className="hc-dim"><br />{w.stage ? `${t(`cw.stage.${w.stage}`)} · ` : ""}{when(w.createdAt)}{w.source ? ` · ${t("cw.roomsFrom", { id: w.source.slice(homeId.length + 1) })}` : ""}</small>
                    </td>
                    <td>
                      <span className={`cw-st cw-st--${w.status}`}>{t(`cw.st.${w.status}`)}</span>
                      {w.option && <small className="hc-mono"><br />→ {w.option.slice(homeId.length + 1)}</small>}
                    </td>
                    <td>{w.entries}</td>
                    <td className="cw-hide-s">{linkState(w)}</td>
                    <td>
                      <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setOpen(open === w.id ? "" : w.id)}>{open === w.id ? t("cw.close") : t("cw.open")}</button>
                      {w.status === "open" && !w.withdrawn && !expired(w) && (
                        <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => void withdraw(w.id)}>{t("cw.withdraw")}</button>
                      )}
                    </td>
                  </tr>
                  {open === w.id && (
                    <tr>
                      <td colSpan={5}><WalkView homeId={homeId} id={w.id} onChanged={load} /></td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

interface Draft { walk: Walk; id: string; label: string; entries: Entry[]; comments: Comment[] }

const WalkView: React.FC<{ homeId: string; id: string; onChanged: () => Promise<void> }> = ({ homeId, id, onChanged }) => {
  const { t, lang } = useT();
  const [d, setD] = React.useState<Draft | null>(null);
  const [fns, setFns] = React.useState<Fn[]>([]);
  const [codes, setCodes] = React.useState<Record<string, string>>({});
  const [thumbs, setThumbs] = React.useState<Record<string, string>>({});
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setD((await readWalk(homeId, id)) as Draft);
    } catch (e) {
      setError(message(e));
    }
  }, [homeId, id]);
  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => {
    homeBoards(homeId, null, { types: true, lang })
      .then((b: { types?: { functions?: Fn[] } }) => setFns(b?.types?.functions ?? []))
      .catch(() => setFns([]));
  }, [homeId, lang]);
  const source = d?.walk.source, loaded = !!d;
  React.useEffect(() => {
    if (!loaded) return;
    // the spaces' numbers, as the walk's own source has them
    homeSpaces(homeId, source ?? null)
      .then((s: { tree: Tree }) => setCodes(Object.fromEntries(flatten(s.tree).filter((x) => x.n.code).map((x) => [x.n.iri, x.n.code!]))))
      .catch(() => setCodes({}));
  }, [homeId, source, loaded]);
  React.useEffect(() => {
    if (!d) return;
    let gone = false;
    const shas = [...new Set(d.entries.flatMap((e) => [...e.photos, ...(e.videos ?? [])]))].slice(0, 40);
    (async () => {
      for (const sha of shas) {
        if (gone) return;
        try {
          const p = (await walkThumb(homeId, sha)) as { thumb: { mimeType: string; data: string } | null };
          if (p.thumb && !gone) setThumbs((x) => ({ ...x, [sha]: `data:${p.thumb!.mimeType};base64,${p.thumb!.data}` }));
        } catch { /* a photo still on its way */ }
      }
    })();
    return () => { gone = true; };
  }, [d, homeId]);

  const act = async (f: () => Promise<unknown>) => {
    setBusy(true); setError("");
    try {
      await f();
      await load();
      await onChanged();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  // the tab first: opened after the answer, the browser would block it
  const show = async (sha: string) => {
    const tab = window.open("", "_blank");
    try {
      const url = (await walkFile(homeId, sha)) as string;
      if (tab) { tab.opener = null; tab.location.href = url; }
    } catch (e) {
      tab?.close();
      setError(message(e));
    }
  };

  if (!d) return <p className="ov-page-sub">{error || t("cap.loading")}</p>;
  const st = d.walk.status;
  return (
    <div className="cw-walk">
      {!d.entries.length ? <p className="ov-page-sub">{t("cw.empty")}</p> : (
        <table className="cw-entries">
          <thead>
            <tr><th>{t("cw.room")}</th><th>{t("cw.device")}</th><th>{t("cw.functions")}</th><th className="cw-hide-s">{t("cw.photos")}</th></tr>
          </thead>
          <tbody>
            {d.entries.map((e) => (
              <tr key={e.id}>
                <td>
                  {numbered(e.room.iri && codes[e.room.iri], e.room.label)}
                  {!e.room.iri && <small>{t("cap.new")}{e.room.levelName ? ` · ${e.room.levelName}` : ""}</small>}
                </td>
                <td>
                  {titleOf(e, t)}
                  {!e.kind && !e.device.iri && <small>{t("cap.new")}</small>}
                  {e.barcode && <small className="hc-mono">{e.barcode}</small>}
                  {e.notes && (e.kind !== "wish" || e.device.label || e.notes.length > 80) && <small>{e.notes}</small>}
                  {(e.comments ?? []).map((c, i) => <p key={i} className="cw-comment">💬 {c.text} <small>{whoOf(c.by)}</small></p>)}
                </td>
                <td>{e.functions.map((c) => <small key={c}>{fnLabel(fns, c, lang, t("cap.other"))}</small>)}</td>
                <td className="cw-hide-s">
                  <div className="cw-thumbs">
                    {[...e.photos, ...(e.videos ?? [])].map((sha) => {
                      const video = !!e.videos?.includes(sha);
                      return (
                        <button key={sha} type="button" className={`cw-thumb${video ? " cap-photo--video" : ""}`} onClick={() => void show(sha)} title={t(video ? "cw.openVideo" : "cw.openPhoto")} aria-label={t(video ? "cw.openVideo" : "cw.openPhoto")}>
                          {thumbs[sha] ? <img src={thumbs[sha]} alt="" /> : video ? "🎥" : "📷"}
                        </button>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d.comments.map((c, i) => <p key={i} className="cw-comment">💬 {c.text} <small className="hc-dim">{[whoOf(c.by), when(c.at)].filter(Boolean).join(" · ")}</small></p>)}
      <div className="cw-form">
        <input style={{ flex: 1, minWidth: 220 }} value={text} maxLength={2000} placeholder={t("cw.commentHint")} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="ov-btn ov-btn--ghost" disabled={busy || !text.trim()} onClick={() => void act(async () => { await commentWalk(homeId, id, text.trim()); setText(""); })}>{t("cw.comment")}</button>
      </div>
      {st === "submitted" && <p className="ov-dim">{t(d.walk.stage === "design" ? "cw.askWishes" : "cw.askClaude")}</p>}
      <div className="cw-form">
        {st === "submitted" && (
          <>
            <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => void act(() => setWalkStatus(homeId, id, "open"))}>{t("cw.reopen")}</button>
            <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => void act(() => setWalkStatus(homeId, id, "done"))}>{t("cw.markDone")}</button>
          </>
        )}
        {st === "taken" && <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => void act(() => setWalkStatus(homeId, id, "done"))}>{t("cw.markDone")}</button>}
      </div>
      {error && <p className="ov-err">{error}</p>}
    </div>
  );
};
