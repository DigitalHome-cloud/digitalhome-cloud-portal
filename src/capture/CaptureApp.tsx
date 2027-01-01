/**
 * The phone walk (darkfactory ADR 0029): recording what is in the house to
 * make its baseline, the as-is to modernise from. Opened from a QR code on
 * the desktop (/c/?k=<token>), no sign-in. Room → function → device: the
 * rooms of the live configuration or a new one; the function in at most
 * three steps (what it does, controlled or plain, the device type), "other"
 * on each; a registered device or a new one, with a barcode, photos and
 * notes. Every entry is saved when it is made; "Finished" hands the walk in,
 * and it waits in the home's inbox for claude.ai to make the baseline.
 * Each step but design also takes the space itself: photos, a short video, its
 * measurements. A design walk asks for wishes instead: room → add, change, move or remove → in the person's words.
 */
import * as React from "react";
import { CameraScanner } from "@dlab5/inventory/react";
import { useT } from "../labels/i18n";
import { Sym } from "./Sym";
import { CaptureError, hello, isVideo, removeEntry, saveEntry, submit, upload } from "./api";
import {
  ROOM_KINDS, SIDES, WANTS, byRoom, childrenOf, devicesFor, emptyForm, entryOf, fnLabel, formOf, isLeaf, metres, missing, otherCode, roomGroups, roomKey,
  suggestedName, symbolOf, titleOf, trail, roomName, type EntryRoom, type Form, type Hello, type Kind,
} from "./model";

const MAX_VIDEOS = 3;

type Step = "home" | "room" | "newRoom" | "function" | "device" | "space" | "wish";

const why = (t: (k: string, v?: Record<string, unknown>) => string, e: unknown) => {
  if (e instanceof CaptureError) {
    if (e.message === "offline") return t("cap.offline");
    if (e.message === "no-endpoint") return t("cap.noEndpoint");
    if (e.message === "video-too-large") return t("cap.videoTooLarge");
    if (e.message === "too-large") return t("cap.tooLarge");
    return e.message;
  }
  return (e as Error)?.message ?? String(e);
};

export const CaptureApp: React.FC<{ token: string }> = ({ token }) => {
  const { t, lang } = useT();
  const [data, setData] = React.useState<Hello | null>(null);
  const [dead, setDead] = React.useState("");
  const [error, setError] = React.useState("");
  const [note, setNote] = React.useState("");
  const [step, setStep] = React.useState<Step>("home");
  const [form, setForm] = React.useState<Form>(emptyForm());
  const [path, setPath] = React.useState("");
  const [other, setOther] = React.useState<string | null>(null);
  const [newRoom, setNewRoom] = React.useState<EntryRoom>({ label: "", cls: "rec:Room" });
  const [newFloor, setNewFloor] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [uploading, setUploading] = React.useState(0);
  /** How much of a video is through, in percent. */
  const [part, setPart] = React.useState<number | null>(null);
  const [previews, setPreviews] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [confirmEnd, setConfirmEnd] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setData(await hello(token));
      setDead("");
    } catch (e) {
      if (e instanceof CaptureError && (e.status === 403 || e.status === 0)) setDead(why(t, e));
      else setError(why(t, e));
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (token) void load(); }, [token, load]);
  React.useEffect(() => { if (note) { const h = setTimeout(() => setNote(""), 2500); return () => clearTimeout(h); } return undefined; }, [note]);
  React.useEffect(() => { window.scrollTo?.(0, 0); }, [step]);

  if (!token) return <Dead text={t("cap.noToken")} t={t} />;
  if (dead) return <Dead text={dead} t={t} />;
  if (!data) return <main className="idc-main"><p className="idc-note">{error || t("cap.loading")}</p></main>;

  const fns = data.functions;
  const handedIn = data.link.status !== "open";
  const groups = roomGroups(data.rooms, data.levels, data.entries, t("cap.noFloor"));
  const design = data.link.stage === "design";
  const nameOf = (r: EntryRoom) => roomName(r, data.rooms);
  const ofSpace = (e: { kind?: string }) => e.kind === "space" || e.kind === "measure";
  /** The step after the room: the details once something is chosen. */
  const after = (f: Form): Step => (f.kind ?? (f.functions.length ? "device" : "function"));
  const start = (room: EntryRoom | null = null, kind: Kind | undefined = design ? "wish" : undefined) => {
    // a space is recorded once: its entry is opened again
    const was = kind === "space" && room ? data.entries.find((e) => ofSpace(e) && roomKey(e.room) === roomKey(room)) : undefined;
    const f = was ? formOf(was) : emptyForm(room, kind);
    setForm(f); setPath(""); setOther(null); setError("");
    setStep(room ? after(f) : "room");
  };
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const addFunction = (code: string) => {
    if (!code) return;
    setForm((f) => ({ ...f, functions: f.functions.includes(code) ? f.functions : [...f.functions, code] }));
    setPath(""); setOther(null); setStep(form.kind ?? "device");
  };

  const save = async () => {
    const m = missing(form);
    if (m) { setStep(m === "room" ? "room" : m === "function" ? "function" : after(form)); return; }
    setBusy(true); setError("");
    try {
      const r = await saveEntry(token, entryOf(form));
      const entries = form.id ? data.entries.map((e) => (e.id === r.entry.id ? r.entry : e)) : [...data.entries, r.entry];
      setData({ ...data, entries });
      setNote(t("cap.saved", { what: titleOf(r.entry, t) }));
      setStep("home");
    } catch (e) {
      setError(why(t, e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!form.id) return;
    setBusy(true);
    try {
      await removeEntry(token, form.id);
      setData({ ...data, entries: data.entries.filter((e) => e.id !== form.id) });
      setStep("home");
    } catch (e) {
      setError(why(t, e));
    } finally {
      setBusy(false);
    }
  };
  const photos = async (files: File[]) => {
    if (!files.length) return;
    let p = form.photos.length, v = form.videos.length;
    const list = files.filter((f) => (isVideo(f) ? ++v <= MAX_VIDEOS : ++p <= 10));
    if (list.length < files.length) setNote(t("cap.enough", { photos: 10, videos: MAX_VIDEOS }));
    setUploading((n) => n + list.length); setError("");
    for (const file of list) {
      try {
        const { sha, video, small } = await upload(token, file, isVideo(file) ? (x) => setPart(Math.round(x * 100)) : undefined);
        const shown = video ? small : file;
        if (shown) setPreviews((x) => ({ ...x, [sha]: URL.createObjectURL(shown) }));
        const k = video ? "videos" : "photos";
        setForm((f) => ({ ...f, [k]: f[k].includes(sha) ? f[k] : [...f[k], sha] }));
      } catch (e) {
        setError(why(t, e));
      } finally {
        setPart(null);
        setUploading((n) => n - 1);
      }
    }
  };
  const finish = async () => {
    setBusy(true);
    try {
      const r = await submit(token);
      setData({ ...data, link: r.link });
      setConfirmEnd(false);
    } catch (e) {
      setError(why(t, e));
    } finally {
      setBusy(false);
    }
  };

  const head = (
    <header className="idc-head">
      <span className="idc-brand">DigitalHome.Cloud</span>
      <span className="idc-tag">{t("cap.tag")}</span>
    </header>
  );
  const back = (to: Step) => <button type="button" className="cap-back" onClick={() => setStep(to)}>‹ {t("cap.back")}</button>;
  const roomLine = form.room ? <p className="idc-room">{nameOf(form.room)}</p> : null;

  // ── the walk so far ──
  if (step === "home") {
    const rooms = byRoom(data.entries);
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          <section className="idc-box">
            <h1 className="cap-h1">{data.link.label}</h1>
            <p className="idc-note">
              {data.smartHomeId ? `${data.smartHomeId} · ` : ""}
              {t("cap.count", { n: data.entries.length })}
            </p>
            {handedIn && <p className="cap-done">{t("cap.handedIn")}</p>}
          </section>
          {note && <p className="cap-toast" role="status">{note}</p>}
          {error && <p className="ov-err">{error}</p>}
          {!handedIn && (
            <button type="button" className="idc-primary cap-big" onClick={() => start()}>
              + {t(design ? "cap.wish" : "cap.record")}
            </button>
          )}
          {!data.entries.length && !handedIn && <p className="idc-note">{t(design ? "cap.howToWish" : "cap.howTo")}</p>}
          {rooms.map((g) => (
            <section key={g.key} className="idc-box">
              <div className="cap-roomhead">
                <h2 className="cap-h2">{nameOf(g.room)}{!g.room.iri && <small className="cap-new"> {t("cap.new")}</small>}</h2>
                {!handedIn && (
                  <span className="cap-row">
                    {!design && !g.entries.some(ofSpace) && <button type="button" className="cap-link" onClick={() => start(g.room, "space")}>+ {t("cap.space")}</button>}
                    <button type="button" className="cap-link" onClick={() => start(g.room)}>+ {t("cap.another")}</button>
                  </span>
                )}
              </div>
              <ul className="cap-list">
                {g.entries.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="cap-entry" disabled={handedIn} onClick={() => { const f = formOf(e); setForm(f); setError(""); setStep(f.kind ?? "device"); }}>
                      {!e.kind && <Sym id={symbolOf(fns, e.functions[0]?.split("/other:")[0] ?? "")} />}
                      <span>
                        <strong>{titleOf(e, t)}</strong>
                        <small>{e.functions.map((c) => fnLabel(fns, c, lang, t("cap.other"))).join(" · ")}</small>
                        {e.kind && e.notes && (ofSpace(e) || e.device.label) && <small>{e.notes}</small>}
                        {(e.comments ?? []).map((c, i) => <small key={i} className="cap-comment">💬 {c.text}</small>)}
                      </span>
                      {(e.photos.length > 0 || !!e.videos?.length) && (
                        <span className="cap-badge">{[e.photos.length ? `📷 ${e.photos.length}` : "", e.videos?.length ? `🎥 ${e.videos.length}` : ""].filter(Boolean).join(" ")}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!handedIn && data.entries.length > 0 && (
            confirmEnd ? (
              <section className="idc-box">
                <p>{t(design ? "cap.finishWish" : "cap.finishAsk", { n: data.entries.length })}</p>
                <button type="button" className="idc-primary" disabled={busy} onClick={() => void finish()}>{t("cap.finishYes")}</button>
                <button type="button" className="idc-ghost" onClick={() => setConfirmEnd(false)}>{t("cap.notYet")}</button>
              </section>
            ) : (
              <button type="button" className="idc-ghost" onClick={() => setConfirmEnd(true)}>✓ {t("cap.finish")}</button>
            )
          )}
          <Langs />
        </main>
      </div>
    );
  }

  // ── 1. the room ──
  if (step === "room") {
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          {back("home")}
          <h1 className="cap-h1">{t("cap.whichRoom")}</h1>
          {groups.map((g) => (
            <section key={g.key} className="idc-box">
              <h2 className="cap-h2 cap-dim">{g.label}</h2>
              <div className="cap-grid">
                {g.rooms.map((r) => (
                  <button key={roomKey(r)} type="button" className={`cap-choice${form.room && roomKey(form.room) === roomKey(r) ? " is-on" : ""}`}
                    onClick={() => { set({ room: r }); setStep(after(form)); }}>
                    {nameOf(r)}{!r.iri && <small> {t("cap.new")}</small>}
                  </button>
                ))}
              </div>
            </section>
          ))}
          <button type="button" className="idc-primary" onClick={() => { setNewRoom({ label: "", cls: "rec:Room", ...(data.levels.length === 1 ? { level: data.levels[0].iri } : {}) }); setNewFloor(!data.levels.length); setStep("newRoom"); }}>
            + {t("cap.newRoom")}
          </button>
        </main>
      </div>
    );
  }

  // ── 1b. a new room: its name, kind and floor ──
  if (step === "newRoom") {
    const ok = newRoom.label.trim() && (newRoom.level || (newFloor && newRoom.levelName?.trim()) || !data.levels.length);
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          {back("room")}
          <h1 className="cap-h1">{t("cap.newRoom")}</h1>
          <section className="idc-box">
            <label className="cap-label">{t("cap.roomKind")}</label>
            <div className="cap-grid">
              {ROOM_KINDS.map((k) => (
                <button key={k.cls} type="button" className={`cap-choice${newRoom.cls === k.cls ? " is-on" : ""}`}
                  onClick={() => setNewRoom((r) => ({ ...r, cls: k.cls, label: !r.label || ROOM_KINDS.some((x) => x.label[lang] === r.label) ? (k.cls === "rec:Room" ? "" : k.label[lang]) : r.label }))}>
                  {k.label[lang]}
                </button>
              ))}
            </div>
            <label className="cap-label" htmlFor="cap-room">{t("cap.roomName")}</label>
            <input id="cap-room" className="idc-input" maxLength={80} value={newRoom.label} placeholder={t("cap.roomNameHint")}
              onChange={(e) => setNewRoom((r) => ({ ...r, label: e.target.value }))} />
            <label className="cap-label">{t("cap.floor")}</label>
            <div className="cap-grid">
              {data.levels.map((l) => (
                <button key={l.iri} type="button" className={`cap-choice${!newFloor && newRoom.level === l.iri ? " is-on" : ""}`}
                  onClick={() => { setNewFloor(false); setNewRoom((r) => ({ ...r, level: l.iri, levelName: undefined })); }}>
                  {l.label}
                </button>
              ))}
              <button type="button" className={`cap-choice${newFloor ? " is-on" : ""}`} onClick={() => { setNewFloor(true); setNewRoom((r) => ({ ...r, level: undefined })); }}>
                {t("cap.otherFloor")}
              </button>
            </div>
            {newFloor && (
              <input className="idc-input" maxLength={80} value={newRoom.levelName ?? ""} placeholder={t("cap.floorHint")}
                onChange={(e) => setNewRoom((r) => ({ ...r, levelName: e.target.value }))} />
            )}
          </section>
          <button type="button" className="idc-primary" disabled={!ok}
            onClick={() => { set({ room: { ...newRoom, label: newRoom.label.trim() } }); setStep(after(form)); }}>
            {t("cap.next")}
          </button>
        </main>
      </div>
    );
  }

  // ── 2. the function: up to three steps, other on each ──
  if (step === "function") {
    const choices = childrenOf(fns, path);
    const crumbs = trail(fns, path, lang);
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          {path ? (
            <button type="button" className="cap-back" onClick={() => { setPath(crumbs.length > 1 ? crumbs[crumbs.length - 2].code : ""); setOther(null); }}>‹ {t("cap.back")}</button>
          ) : back(form.kind ?? (form.functions.length ? "device" : "room"))}
          {roomLine}
          <h1 className="cap-h1">{path ? crumbs.map((c) => c.label).join(" › ") : t("cap.whatFunction")}</h1>
          <div className="cap-grid cap-grid--fn">
            {!design && !path && !form.functions.length && form.room && (
              <button type="button" className="cap-choice cap-fn" onClick={() => start(form.room, "space")}>
                <span className="cap-sym cap-sym--none" aria-hidden="true">▢</span>
                <span>{t("cap.space")}<small className="cap-sub">{t("cap.spaceWhat")}</small></span>
              </button>
            )}
            {choices.map((f) => (
              <button key={f.code} type="button" className="cap-choice cap-fn" onClick={() => (isLeaf(fns, f.code) ? addFunction(f.code) : setPath(f.code))}>
                <Sym id={symbolOf(fns, f.code)} />
                <span>{f.label[lang] || f.label.en}</span>
              </button>
            ))}
            <button type="button" className={`cap-choice cap-fn${other !== null ? " is-on" : ""}`} onClick={() => setOther("")}>
              <span className="cap-sym cap-sym--none" aria-hidden="true">…</span>
              <span>{t("cap.otherChoice")}</span>
            </button>
          </div>
          {other !== null && (
            <section className="idc-box">
              <label className="cap-label" htmlFor="cap-other">{t("cap.otherWhat")}</label>
              <input id="cap-other" className="idc-input" autoFocus maxLength={80} value={other} onChange={(e) => setOther(e.target.value)} />
              <button type="button" className="idc-primary" disabled={!other.trim()} onClick={() => addFunction(otherCode(path, other))}>{t("cap.next")}</button>
            </section>
          )}
        </main>
      </div>
    );
  }

  // ── 3. the details ──
  const roomHead = (
    <>
          <div className="cap-roomhead">
            <p className="idc-room">{form.room ? nameOf(form.room) : ""}</p>
            <button type="button" className="cap-link" onClick={() => setStep("room")}>{t("cap.change")}</button>
          </div>
    </>
  );
  const functionList = (
    <>
          <ul className="cap-chips">
            {form.functions.map((c) => (
              <li key={c}>
                <Sym id={symbolOf(fns, c.split("/other:")[0])} />
                {fnLabel(fns, c, lang, t("cap.other"))}
                <button type="button" aria-label={t("cap.removeFunction")} onClick={() => set({ functions: form.functions.filter((x) => x !== c) })}>×</button>
              </li>
            ))}
          </ul>
          <button type="button" className="cap-link" onClick={() => { setPath(""); setOther(null); setStep("function"); }}>
            + {form.functions.length ? t("cap.moreFunction") : t("cap.addFunction")}
          </button>
    </>
  );
  const take = (icon: string, word: string, accept: string, camera: boolean) => (
    <label className="idc-camera">
      <input type="file" accept={accept} {...(camera ? { capture: "environment" as const } : {})} multiple hidden onChange={(e) => { void photos([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <span className="idc-ghost cap-photobtn">{icon} {t(word)}</span>
    </label>
  );
  const photoPart = (
    <>
          <label className="cap-label">{t("cap.photos")}</label>
          {form.photos.length + form.videos.length > 0 && (
            <div className="idc-photos">
              {form.photos.map((sha) => (
                <button key={sha} type="button" className="cap-photo" onClick={() => set({ photos: form.photos.filter((x) => x !== sha) })} aria-label={t("cap.removePhoto")}>
                  {previews[sha] ? <img src={previews[sha]} alt="" /> : <span className="idc-doc">📷</span>}
                </button>
              ))}
              {form.videos.map((sha) => (
                <button key={sha} type="button" className="cap-photo cap-photo--video" onClick={() => set({ videos: form.videos.filter((x) => x !== sha) })} aria-label={t("cap.removeVideo")}>
                  {previews[sha] ? <img src={previews[sha]} alt="" /> : <span className="idc-doc">🎥</span>}
                </button>
              ))}
            </div>
          )}
          {uploading > 0 ? (
            <p className="idc-note" role="status">{t("cap.uploading", { n: uploading })}{part !== null ? ` ${part} %` : ""}</p>
          ) : (
            <div className="cap-take">
              {form.photos.length < 10 && take("📷", "cap.takePhoto", "image/jpeg,image/png,image/webp", true)}
              {form.videos.length < MAX_VIDEOS && take("🎥", "cap.takeVideo", "video/mp4,video/quicktime,video/webm", true)}
              {take("🖼", "cap.gallery", "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm", false)}
            </div>
          )}
    </>
  );
  const savePart = (
    <>
        {error && <p className="ov-err">{error}</p>}
        <button type="button" className="idc-primary cap-big" disabled={busy || uploading > 0 || !!missing(form)} onClick={() => void save()}>
          {form.id ? t("cap.saveChange") : t("cap.save")}
        </button>
        {form.id && <button type="button" className="idc-ghost" disabled={busy} onClick={() => void remove()}>{t("cap.remove")}</button>}
    </>
  );

  // ── 3a. the space itself: pictures, its size, notes ──
  if (step === "space") {
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          {back("home")}
          <section className="idc-box">
            {roomHead}
            <h2 className="cap-h2">{t("cap.space")}</h2>
            <p className="idc-note">{t("cap.spaceHint")}</p>
            {photoPart}
            <h2 className="cap-h2">{t("cap.measure")}</h2>
            <p className="idc-note">{t("cap.measureHint")}</p>
            {SIDES.map((k) => {
              const v = form.measures[k];
              return (
                <React.Fragment key={k}>
                  <label className="cap-label" htmlFor={`cap-${k}`}>{t(`cap.m.${k}`)} (m)</label>
                  <input id={`cap-${k}`} className="idc-input" inputMode="decimal" maxLength={8} value={v} placeholder={t(`cap.m.${k}Hint`)}
                    onChange={(e) => set({ measures: { ...form.measures, [k]: e.target.value } })} />
                  {v.trim() && metres(v) === null && <p className="idc-fine">{t("cap.m.bad")}</p>}
                </React.Fragment>
              );
            })}
            <label className="cap-label" htmlFor="cap-notes">{t("cap.notes")}</label>
            <textarea id="cap-notes" className="idc-input" rows={3} maxLength={2000} value={form.notes} placeholder={t("cap.measureNotes")} onChange={(e) => set({ notes: e.target.value })} />
          </section>
          {savePart}
        </main>
      </div>
    );
  }

  const { here, elsewhere } = devicesFor(data.devices, form.room ?? { label: "" });

  // ── 3b. a wish ──
  if (step === "wish") {
    return (
      <div className="ov idc cap">
        {head}
        <main className="idc-main">
          {back("home")}
          <section className="idc-box">
            {roomHead}
            <h2 className="cap-h2">{t("cap.whatWish")}</h2>
            <div className="cap-grid">
              {WANTS.map((w) => (
                <button key={w} type="button" className={`cap-choice${form.want === w ? " is-on" : ""}`} aria-pressed={form.want === w}
                  onClick={() => set({ want: w, ...(w === "add" ? { device: { label: "" } } : {}) })}>{t(`cap.want.${w}`)}</button>
              ))}
            </div>
            {form.want && (
              <>
                {form.want !== "add" && here.length > 0 && (
                  <>
                    <label className="cap-label">{t("cap.wishWhich")}</label>
                    <div className="cap-grid">
                      {here.map((d) => (
                        <button key={d.iri} type="button" className={`cap-choice${form.device.iri === d.iri ? " is-on" : ""}`}
                          onClick={() => set({ device: form.device.iri === d.iri ? { label: "" } : { iri: d.iri, label: d.label } })}>{d.label}</button>
                      ))}
                    </div>
                  </>
                )}
                <label className="cap-label" htmlFor="cap-notes">{t("cap.wishWords")}</label>
                <textarea id="cap-notes" className="idc-input" rows={4} maxLength={2000} value={form.notes} placeholder={t(`cap.wishHint.${form.want}`)} onChange={(e) => set({ notes: e.target.value })} />
                {form.want === "add" && functionList}
                {photoPart}
              </>
            )}
          </section>
          {savePart}
        </main>
      </div>
    );
  }

  // ── 3c. the device: registered or new; several functions; barcode, photos, notes ──
  const pickDevice = (d: { iri: string; label: string }) => set({ device: form.device.iri === d.iri ? { label: "" } : { iri: d.iri, label: d.label } });
  const name = form.device.iri ? "" : form.device.label;
  return (
    <div className="ov idc cap">
      {head}
      <main className="idc-main">
        {back("home")}
        <section className="idc-box">
          {roomHead}
          {functionList}
        </section>

        <section className="idc-box">
          <h2 className="cap-h2">{t("cap.whichDevice")}</h2>
          {(here.length > 0 || elsewhere.length > 0) && (
            <>
              <p className="idc-note">{t("cap.registered")}</p>
              {here.length > 0 && (
                <div className="cap-grid">
                  {here.map((d) => (
                    <button key={d.iri} type="button" className={`cap-choice${form.device.iri === d.iri ? " is-on" : ""}`} onClick={() => pickDevice(d)}>{d.label}</button>
                  ))}
                </div>
              )}
              {elsewhere.length > 0 && (
                <details className="cap-more" open={!here.length && elsewhere.length <= 12}>
                  <summary>{t("cap.elsewhere", { n: elsewhere.length })}</summary>
                  <div className="cap-grid">
                    {elsewhere.map((d) => (
                      <button key={d.iri} type="button" className={`cap-choice${form.device.iri === d.iri ? " is-on" : ""}`} onClick={() => pickDevice(d)}>{d.label}</button>
                    ))}
                  </div>
                </details>
              )}
              <p className="idc-note">{t("cap.orNew")}</p>
            </>
          )}
          <label className="cap-label" htmlFor="cap-name">{t("cap.deviceName")}</label>
          <input id="cap-name" className="idc-input" maxLength={80} value={name} placeholder={suggestedName(fns, form.functions, lang) || t("cap.deviceHint")}
            onFocus={() => { if (!form.device.iri && !form.device.label) set({ device: { label: suggestedName(fns, form.functions, lang) } }); }}
            onChange={(e) => set({ device: { label: e.target.value } })} />

          <label className="cap-label">{t("cap.barcode")}</label>
          {scanning ? (
            <div className="cap-scan">
              <CameraScanner auto onFound={(raw) => { set({ barcode: String(raw).slice(0, 64) }); setScanning(false); }} />
              <button type="button" className="idc-ghost" onClick={() => setScanning(false)}>{t("cap.stopScan")}</button>
            </div>
          ) : (
            <div className="cap-row">
              <input className="idc-input" maxLength={64} inputMode="text" value={form.barcode} placeholder={t("cap.barcodeHint")} onChange={(e) => set({ barcode: e.target.value })} />
              <button type="button" className="cap-tool" onClick={() => setScanning(true)}>{t("cap.scan")}</button>
            </div>
          )}

          {photoPart}
          <p className="idc-fine">{t("cap.photoHint")}</p>

          <label className="cap-label" htmlFor="cap-notes">{t("cap.notes")}</label>
          <textarea id="cap-notes" className="idc-input" rows={3} maxLength={2000} value={form.notes} placeholder={t("cap.notesHint")} onChange={(e) => set({ notes: e.target.value })} />
        </section>

        {savePart}
      </main>
    </div>
  );
};

const Dead: React.FC<{ text: string; t: (k: string) => string }> = ({ text, t }) => (
  <div className="ov idc cap">
    <header className="idc-head"><span className="idc-brand">DigitalHome.Cloud</span><span className="idc-tag">{t("cap.tag")}</span></header>
    <main className="idc-main">
      <section className="idc-box idc-off">
        <p>{text}</p>
        <p className="idc-note">{t("cap.askNew")}</p>
      </section>
    </main>
  </div>
);

/** The same walk in another language: the token stays in the address. */
const Langs: React.FC = () => {
  const { lang } = useT();
  if (typeof window === "undefined") return null;
  const q = window.location.search;
  return (
    <p className="idc-fine cap-langs">
      {(["en", "de", "fr"] as const).map((l) => (
        l === lang ? <strong key={l}>{l.toUpperCase()}</strong> : <a key={l} href={`${l === "en" ? "" : `/${l}`}/c/${q}`}>{l.toUpperCase()}</a>
      ))}
    </p>
  );
};
