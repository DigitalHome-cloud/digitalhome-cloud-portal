import * as React from "react";
import { Link } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { LabelSheet, matchesArticle, useInventory } from "@dlab5/inventory/react";
import { useInvScope } from "./InvScope";
import { inventoryClient as inv } from "../../utils/inventory";
import { configurations, graphText } from "../../utils/homeConfig";
import { liveRooms } from "../../utils/twinRooms";
import { loadModels } from "../../utils/market";
import { MatchUnits } from "../../inventory/MatchUnits";

// The Inventory page's tabs (darkfactory ADR 0021, amended 2026-12-08):
// Devices (the units of the active home), Catalogue (the organisation's
// articles, shared by all its homes), Places (the rooms and areas of the twin,
// and what stands in them), Labels (QR labels for places and devices).

function useLoad(fn, deps) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState("");
  const [round, setRound] = React.useState(0);
  React.useEffect(() => {
    let gone = false;
    setError("");
    fn().then((d) => !gone && setData(d)).catch((e) => !gone && (setError(e.message), setData((x) => x ?? [])));
    return () => { gone = true; };
  }, [...deps, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: () => setRound((r) => r + 1) };
}

function useRun() {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const run = async (fn, ok = "") => {
    setBusy(true); setError(""); setMsg("");
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const note = (
    <>
      {error && <p className="ov-err" role="alert">{error}</p>}
      {msg && <p className="ov-msg">{msg}</p>}
    </>
  );
  return { busy, run, note };
}

const unitHref = (id) => `/t/?u=${encodeURIComponent(id)}`;
const boxHref = (id) => `/t/?b=${encodeURIComponent(id)}`;

/* ------------------------------------------------------------- Devices ---- */

export function DevicesTab() {
  const { t } = useTranslation();
  const { here, admin, smartHomeId } = useInvScope();
  const homeId = here.homeId;
  const units = useLoad(() => inv.read("units", { homeId }), [homeId]);
  const articles = useLoad(() => inv.read("articles", { homeId }), [homeId]);
  const places = useLoad(() => inv.read("boxes", { homeId }), [homeId]);
  const { busy, run, note } = useRun();
  const [q, setQ] = React.useState("");
  const [add, setAdd] = React.useState({ articleId: "", serial: "", boxId: "" });
  const [plan, setPlan] = React.useState(null);

  const words = q.trim().toLowerCase();
  const shown = (units.data || []).filter((u) => !words ||
    `${u.articleName || ""} ${u.name || ""} ${u.serial || ""} ${u.place || ""} ${u.location || ""}`.toLowerCase().includes(words))
    .sort((a, b) => (a.place || "~").localeCompare(b.place || "~") || (a.articleName || "").localeCompare(b.articleName || ""));

  const receive = () => run(async () => {
    await inv.change("receive", { homeId, articleId: add.articleId, boxId: add.boxId || undefined,
      units: [{ serial: add.serial.trim() || undefined }] });
    setAdd({ ...add, serial: "" });
    units.reload();
  }, t("inv.devices.added", { defaultValue: "Added." }));

  const importOld = (dryRun) => run(async () => {
    const r = await inv.change("importDevices", { homeId, dryRun });
    setPlan(r);
    if (!dryRun) { units.reload(); articles.reload(); }
  });

  return (
    <div className="invp-grid">
      <div className="invp-card">
        <h3>{t("inv.devices.add", { defaultValue: "Add a device" })}</h3>
        <div className="inv-form">
          <select className="inv-select" value={add.articleId} onChange={(e) => setAdd({ ...add, articleId: e.target.value })}
            aria-label={t("inv.col.article", { defaultValue: "Article" })}>
            <option value="">{t("inv.devices.which", { defaultValue: "Which article?" })}</option>
            {(articles.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}{a.mpn ? ` · ${a.mpn}` : ""}</option>)}
          </select>
          <input className="inv-input" style={{ maxWidth: "14rem" }} placeholder={t("inv.col.serial", { defaultValue: "Serial number" })}
            value={add.serial} onChange={(e) => setAdd({ ...add, serial: e.target.value })} />
          <select className="inv-select" value={add.boxId} onChange={(e) => setAdd({ ...add, boxId: e.target.value })}
            aria-label={t("inv.col.place", { defaultValue: "Place" })}>
            <option value="">{t("inv.devices.noPlace", { defaultValue: "No place yet" })}</option>
            {(places.data || []).map((b) => <option key={b.id} value={b.id}>{b.parentName ? `${b.parentName} · ` : ""}{b.name}</option>)}
          </select>
          <button type="button" data-help={t("help.devices.add", { defaultValue: "Record this device in the home, in the place you chose, as one of the article." })} className="ov-btn ov-btn--primary" disabled={busy || !add.articleId} onClick={receive}>
            {t("inv.devices.addBtn", { defaultValue: "Add" })}</button>
        </div>
        {!(articles.data || []).length && articles.data && (
          <p className="ov-dim">{t("inv.devices.noArticles", { defaultValue: "The catalogue is empty: add the article first (Catalogue tab)." })}</p>
        )}
        {note}
      </div>

      <div className="invp-card">
        <div className="invp-row" style={{ justifyContent: "space-between" }}>
          <h3>{t("inv.devices.title", { defaultValue: "Devices in this home" })} <span className="ov-dim">({shown.length})</span></h3>
          <input className="ov-input" type="search" placeholder={t("inv.find", { defaultValue: "Find…" })} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {units.error && <p className="ov-err">{units.error}</p>}
        {units.data === null ? <p className="ov-dim">…</p> : shown.length === 0 ? (
          <p className="ov-dim">{t("inv.devices.none", { defaultValue: "No devices yet." })}</p>
        ) : (
          <table className="invp-table">
            <thead><tr>
              <th>{t("inv.col.device", { defaultValue: "Device" })}</th>
              <th>{t("inv.col.serial", { defaultValue: "Serial number" })}</th>
              <th>{t("inv.col.place", { defaultValue: "Place" })}</th>
              <th className="invp-hide-s">{t("inv.col.state", { defaultValue: "State" })}</th>
            </tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <td><Link className="ov-link" to={unitHref(u.id)}>{u.name || u.articleName || u.id}</Link>
                    {u.name && u.articleName && <div className="ov-dim">{u.articleName}</div>}</td>
                  <td className="invp-code">{u.serial || "—"}</td>
                  <td>{u.place || u.location || <span className="ov-dim">—</span>}</td>
                  <td className="invp-hide-s ov-dim">{u.state}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <MatchUnits homeId={homeId} smartHomeId={smartHomeId} units={units.data} />

      {admin && (
        <div className="invp-card">
          <h3>{t("inv.import.title", { defaultValue: "The old device list" })}</h3>
          <p className="ov-dim">{t("inv.import.how", { defaultValue: "Brings the devices recorded before the inventory over: one article per model, one device per serial number, in the room of the same name. Look first, then bring them over; running it again brings nothing twice." })}</p>
          <div className="invp-row">
            <button type="button" data-help={t("help.import.look", { defaultValue: "Show what would be brought over from the old device list, without changing anything." })} className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => importOld(true)}>{t("inv.import.look", { defaultValue: "Look" })}</button>
            {plan?.dryRun && plan.plan.some((p) => p.action === "import") && (
              <button type="button" data-help={t("help.import.go", { defaultValue: "Bring the old devices over: one article per model, one device per serial number." })} className="ov-btn ov-btn--primary" disabled={busy} onClick={() => importOld(false)}>
                {t("inv.import.go", { defaultValue: "Bring them over" })}</button>
            )}
          </div>
          {plan && (
            <>
              <p className="ov-dim">{t("inv.import.summary", { defaultValue: "{{n}} devices in the old list; {{i}} to bring over.", n: plan.devices, i: plan.plan.filter((p) => p.action === "import").length })}{!plan.dryRun && ` ${t("inv.import.done", { defaultValue: "Done." })}`}</p>
              <table className="invp-table">
                <tbody>
                  {plan.plan.map((p) => (
                    <tr key={p.device}>
                      <td>{p.model || "—"}</td><td className="invp-code">{p.serial || "—"}</td>
                      <td>{p.room || p.location || ""}</td>
                      <td className="ov-dim">{p.action === "skip" ? t("inv.import.skip", { defaultValue: "already here" }) : p.article === "new" ? t("inv.import.newArticle", { defaultValue: "new article" }) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- Catalogue ---- */

const EMPTY = { name: "", category: "", manufacturer: "", mpn: "", sameAs: "" };

export function CatalogueTab() {
  const { t, i18n } = useTranslation();
  const { here, admin } = useInvScope();
  const homeId = here.homeId;
  const lang = (i18n.language || "en").slice(0, 2);
  const articles = useLoad(() => inv.read("articles", { homeId }), [homeId]);
  const cats = useLoad(() => inv.read("categories", { homeId }), [homeId]);
  const { busy, run, note } = useRun();
  const [q, setQ] = React.useState("");
  const [edit, setEdit] = React.useState(null);
  const [market, setMarket] = React.useState({ q: "", hits: null });

  const catName = (code) => {
    const c = (cats.data || []).find((x) => x.code === code);
    return c ? c.label?.[lang] || c.label?.en || code : code;
  };
  const save = () => run(async () => {
    const a = { ...edit, sameAs: edit.sameAs || (edit.id ? null : undefined) };
    await inv.change("saveArticle", { orgId: here.orgId, article: a });
    setEdit(null);
    articles.reload();
  }, t("inv.saved", { defaultValue: "Saved." }));
  const remove = (a) => run(async () => {
    await inv.change("deleteArticle", { orgId: here.orgId, id: a.id });
    articles.reload();
  });
  const findMarket = () => run(async () => setMarket({ ...market, hits: await loadModels({ query: market.q.trim() || null }) }));
  const adopt = (m) => {
    const type = String(m.deviceType || "").toLowerCase();
    const cat = (cats.data || []).find((c) => Object.values(c.label || {}).some((l) => String(l).toLowerCase() === type));
    setEdit({ ...EMPTY, name: m.description || m.modelNumber, manufacturer: m.brand || "", mpn: m.modelNumber || "",
      sameAs: m.article || "", category: cat?.code || "" });
  };

  const shown = (articles.data || []).filter((a) => matchesArticle(a, q));
  return (
    <div className="invp-grid">
      <p className="ov-dim">{t("inv.cat.about", { defaultValue: "The catalogue of {{org}}: every home of the organisation shares it. A device is one of an article.", org: here.orgName })}</p>
      {admin && !edit && (
        <div className="invp-row">
          <button type="button" data-help={t("help.cat.new", { defaultValue: "Add an article to your organisation's catalogue: every home of the organisation sees it." })} className="ov-btn ov-btn--primary" onClick={() => setEdit({ ...EMPTY })}>{t("inv.cat.new", { defaultValue: "New article" })}</button>
        </div>
      )}
      {edit && (
        <div className="invp-card">
          <h3>{edit.id ? t("inv.cat.edit", { defaultValue: "Change the article" }) : t("inv.cat.new", { defaultValue: "New article" })}</h3>
          <div className="inv-form">
            <input className="inv-input" placeholder={t("inv.cat.name", { defaultValue: "Name" })} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <select className="inv-select" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}
              aria-label={t("inv.cat.category", { defaultValue: "Category" })}>
              <option value="">{t("inv.cat.category", { defaultValue: "Category" })}</option>
              {(cats.data || []).map((c) => <option key={c.code} value={c.code}>{c.label?.[lang] || c.label?.en || c.code}</option>)}
            </select>
            <input className="inv-input" style={{ maxWidth: "12rem" }} placeholder={t("inv.cat.maker", { defaultValue: "Manufacturer" })} value={edit.manufacturer || ""} onChange={(e) => setEdit({ ...edit, manufacturer: e.target.value })} />
            <input className="inv-input" style={{ maxWidth: "12rem" }} placeholder={t("inv.cat.mpn", { defaultValue: "Part number" })} value={edit.mpn || ""} onChange={(e) => setEdit({ ...edit, mpn: e.target.value })} />
          </div>
          <label className="inv-check" data-help={t("help.cat.sync", { defaultValue: "Name, category, maker, part number, datasheet and shop numbers stay the same in your linked Maker-5 organisation, both ways. Devices, stock and labels stay each system's own." })}>
            <input type="checkbox" checked={Boolean(edit.sync)} onChange={(e) => setEdit({ ...edit, sync: e.target.checked })} />{" "}
            {t("inv.cat.sync", { defaultValue: "Kept in step with Maker-5" })}
          </label>
          {edit.sameAs && <p className="ov-dim">{t("inv.cat.sameAs", { defaultValue: "From the Marketplace:" })} <code>{edit.sameAs}</code></p>}
          <div className="invp-row">
            <button type="button" data-help={t("help.cat.save", { defaultValue: "Save the article for all homes of the organisation." })} className="ov-btn ov-btn--primary" disabled={busy || !edit.name.trim() || !edit.category} onClick={save}>{t("inv.save", { defaultValue: "Save" })}</button>
            <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setEdit(null)}>{t("inventory.action.cancel", { defaultValue: "Cancel" })}</button>
          </div>
          {!edit.id && (
            <details className="inv-more" style={{ marginTop: "0.6rem" }}>
              <summary>{t("inv.cat.fromMarket", { defaultValue: "Take it from the Marketplace" })}</summary>
              <div className="inv-form">
                <input className="ov-input" type="search" value={market.q} onChange={(e) => setMarket({ ...market, q: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && findMarket()} placeholder={t("inv.find", { defaultValue: "Find…" })} />
                <button type="button" data-help={t("help.cat.find", { defaultValue: "Search the Marketplace for this device." })} className="ov-btn ov-btn--ghost" disabled={busy} onClick={findMarket}>{t("inv.find", { defaultValue: "Find…" })}</button>
              </div>
              <ul className="inv-list">
                {(market.hits || []).slice(0, 20).map((m) => (
                  <li key={m.article} className="inv-list__row">
                    <span><strong>{m.description || m.modelNumber}</strong> <span className="ov-dim">· {m.brand} · {m.modelNumber}</span></span>
                    <button type="button" data-help={t("help.cat.take", { defaultValue: "Take the Marketplace's data into the article; it stays linked to the Marketplace entry." })} className="ov-btn ov-btn--ghost" onClick={() => adopt(m)}>{t("inv.cat.take", { defaultValue: "Take" })}</button>
                  </li>
                ))}
                {market.hits && !market.hits.length && <li className="ov-dim">{t("tp.none", { defaultValue: "Nothing found." })}</li>}
              </ul>
            </details>
          )}
        </div>
      )}
      {note}
      <div className="invp-card">
        <div className="invp-row" style={{ justifyContent: "space-between" }}>
          <h3>{t("inv.cat.title", { defaultValue: "Articles" })} <span className="ov-dim">({shown.length})</span></h3>
          <input className="ov-input" type="search" placeholder={t("inv.find", { defaultValue: "Find…" })} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {articles.error && <p className="ov-err">{articles.error}</p>}
        <table className="invp-table">
          <thead><tr>
            <th>{t("inv.cat.name", { defaultValue: "Name" })}</th>
            <th className="invp-hide-s">{t("inv.cat.category", { defaultValue: "Category" })}</th>
            <th className="invp-hide-s">{t("inv.cat.mpn", { defaultValue: "Part number" })}</th>
            <th>{t("inv.cat.count", { defaultValue: "Devices" })}</th>
            {admin && <th />}
          </tr></thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.id}>
                <td>{a.name}{a.sync && (a.twin?.url
                  ? <> <a className="ov-pill" href={a.twin.url} target="_blank" rel="noreferrer" data-help={t("help.cat.m5", { defaultValue: "Kept in step with Maker-5: open it there." })}>⇄ M5</a></>
                  : <> <span className="ov-pill" data-help={t("help.cat.m5wait", { defaultValue: "Kept in step with Maker-5: it goes there on the next sync." })}>⇄ M5</span></>)}
                  {a.manufacturer && <div className="ov-dim">{a.manufacturer}</div>}</td>
                <td className="invp-hide-s">{catName(a.category)}</td>
                <td className="invp-hide-s invp-code">{a.mpn || "—"}</td>
                <td>{a.onHand}</td>
                {admin && (
                  <td className="invp-row">
                    <button type="button" data-help={t("help.cat.modify", { defaultValue: "Change the article for every home of the organisation." })} className="ov-btn ov-btn--ghost" onClick={() => setEdit({ ...EMPTY, ...a, sameAs: a.sameAs || "" })}>{t("inventory.action.modify", { defaultValue: "Modify" })}</button>
                    {!a.onHand && <button type="button" data-help={t("help.cat.delete", { defaultValue: "Remove the article; only possible while no device of it is recorded." })} className="ov-btn ov-btn--danger" disabled={busy} onClick={() => remove(a)}>{t("inventory.action.delete", { defaultValue: "Delete" })}</button>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Places ---- */

const INNER_KINDS = ["cabinet", "shelf", "drawer", "box", "bench", "bag", "folder"];

export function PlacesTab() {
  const { t } = useTranslation();
  const kindName = useInventory().t;
  const { here } = useInvScope();
  const homeId = here.homeId;
  const places = useLoad(() => inv.read("boxes", { homeId }), [homeId]);
  const { busy, run, note } = useRun();
  const [gone, setGone] = React.useState([]);
  const [add, setAdd] = React.useState({ parentId: "", name: "", kind: "cabinet" });

  const sync = () => run(async () => {
    const { live, rooms } = await liveRooms(homeId, { configurations, graphText });
    if (!live) throw new Error(t("inv.places.noLive", { defaultValue: "This home has no live configuration yet: design it in the Designer first." }));
    if (!rooms.length) throw new Error(t("inv.places.noRooms", { defaultValue: "The live configuration has no rooms." }));
    const r = await inv.change("syncRooms", { homeId, rooms: rooms.map(({ iri, label }) => ({ iri, label })) });
    setGone(r.gone || []);
    places.reload();
  }, t("inv.places.synced", { defaultValue: "The rooms follow the live configuration." }));
  const save = () => run(async () => {
    await inv.change("saveBox", { homeId, box: { name: add.name.trim(), kind: add.kind, parentId: add.parentId } });
    setAdd({ ...add, name: "" });
    places.reload();
  });
  const remove = (b) => run(async () => { await inv.change("deleteBox", { homeId, id: b.id }); places.reload(); });

  const all = places.data || [];
  const rooms = all.filter((b) => b.kind === "room").sort((a, b) => a.name.localeCompare(b.name));
  const under = (id) => all.filter((b) => b.parentId === id);
  const tree = (b, depth) => (
    <React.Fragment key={b.id}>
      <li className="inv-list__row" style={{ marginLeft: `${depth * 1.2}rem` }}>
        <span><Link className="ov-link" to={boxHref(b.id)}>{b.name}</Link> <span className="ov-dim">· {kindName(`bx.kind.${b.kind}`)}</span></span>
        {b.kind !== "room" && <button type="button" data-help={t("help.places.delete", { defaultValue: "Remove this place; the devices in it stay in the home, without a place." })} className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => remove(b)}>{t("inventory.action.delete", { defaultValue: "Delete" })}</button>}
      </li>
      {under(b.id).map((c) => tree(c, depth + 1))}
    </React.Fragment>
  );
  const loose = all.filter((b) => b.kind !== "room" && !b.parentId);

  return (
    <div className="invp-grid">
      <div className="invp-card">
        <h3>{t("inv.places.rooms", { defaultValue: "Rooms and areas" })}</h3>
        <p className="ov-dim">{t("inv.places.how", { defaultValue: "The rooms and areas come from the home's live configuration. Sync them after a change in the Designer; a room that left it stays until it is empty." })}</p>
        <button type="button" data-help={t("help.places.sync", { defaultValue: "Read the rooms and areas of the live configuration and make them the home's top places." })} className="ov-btn ov-btn--primary" disabled={busy} onClick={sync}>{t("inv.places.sync", { defaultValue: "Sync rooms from the twin" })}</button>
        {note}
        {gone.length > 0 && <p className="ov-err">{t("inv.places.gone", { defaultValue: "No longer in the live configuration:" })} {gone.map((g) => g.name).join(", ")}</p>}
        {places.error && <p className="ov-err">{places.error}</p>}
        <ul className="inv-list">
          {rooms.map((r) => tree(r, 0))}
          {loose.map((b) => tree(b, 0))}
        </ul>
        {places.data && !all.length && <p className="ov-dim">{t("inv.places.none", { defaultValue: "No places yet: sync the rooms." })}</p>}
      </div>
      {all.length > 0 && (
        <div className="invp-card">
          <h3>{t("inv.places.add", { defaultValue: "A cabinet, a shelf, a box in a room" })}</h3>
          <div className="inv-form">
            <select className="inv-select" value={add.parentId} onChange={(e) => setAdd({ ...add, parentId: e.target.value })} aria-label={t("inv.places.in", { defaultValue: "In…" })}>
              <option value="">{t("inv.places.in", { defaultValue: "In…" })}</option>
              {all.map((b) => <option key={b.id} value={b.id}>{b.parentName ? `${b.parentName} · ` : ""}{b.name}</option>)}
            </select>
            <select className="inv-select" value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value })}>
              {INNER_KINDS.map((k) => <option key={k} value={k}>{kindName(`bx.kind.${k}`)}</option>)}
            </select>
            <input className="inv-input" style={{ maxWidth: "14rem" }} placeholder={t("inv.cat.name", { defaultValue: "Name" })} value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} />
            <button type="button" data-help={t("help.places.add", { defaultValue: "Add a cabinet, shelf or box inside the place you chose." })} className="ov-btn ov-btn--primary" disabled={busy || !add.parentId || !add.name.trim()} onClick={save}>{t("inv.devices.addBtn", { defaultValue: "Add" })}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- Labels ---- */

export function LabelsTab() {
  const { t } = useTranslation();
  const { here, smartHomeId } = useInvScope();
  const homeId = here.homeId;
  const { busy, run, note } = useRun();
  const [sheet, setSheet] = React.useState(null);
  const [n, setN] = React.useState(21);

  const rooms = () => run(async () => {
    const got = await inv.change("labelRooms", { homeId });
    if (!got.length) throw new Error(t("inv.places.none", { defaultValue: "No places yet: sync the rooms." }));
    setSheet({ layout: "box", items: got.map((r) => ({ code: r.code, title: r.name, sub: smartHomeId })) });
  });
  const blank = () => run(async () => {
    const got = await inv.change("mintCodes", { homeId, n: Math.max(1, Math.min(200, Number(n) || 1)) });
    setSheet({ layout: "tag", items: got.map((c) => ({ code: c.code })) });
  });

  return (
    <div className="invp-grid">
      <div className="invp-card">
        <h3>{t("inv.labels.rooms", { defaultValue: "Labels for the rooms" })}</h3>
        <p className="ov-dim">{t("inv.labels.roomsHow", { defaultValue: "One label per room and area, for the door: scanned, it shows what is in the room, and Put in files a device there. A room that has its label keeps it." })}</p>
        <button type="button" data-help={t("help.labels.rooms", { defaultValue: "Print one label per room and area, for the door: scanned, it shows what is inside." })} className="ov-btn ov-btn--primary" disabled={busy} onClick={rooms}>{t("inv.labels.roomsBtn", { defaultValue: "Print the room labels" })}</button>
      </div>
      <div className="invp-card">
        <h3>{t("inv.labels.blank", { defaultValue: "Labels for devices" })}</h3>
        <p className="ov-dim">{t("inv.labels.blankHow", { defaultValue: "Blank labels: stick one on a device, scan it, and say which device it is." })}</p>
        <div className="inv-form">
          <input className="inv-input inv-input--num" type="number" min={1} max={200} value={n} onChange={(e) => setN(e.target.value)} />
          <button type="button" data-help={t("help.labels.blank", { defaultValue: "Print labels with fresh codes: stick one on a device, scan it, say which device it is." })} className="ov-btn ov-btn--primary" disabled={busy} onClick={blank}>{t("inv.labels.blankBtn", { defaultValue: "Print blank labels" })}</button>
        </div>
      </div>
      {note}
      {sheet && <LabelSheet items={sheet.items} layout={sheet.layout} onClose={() => setSheet(null)} />}
    </div>
  );
}
