import * as React from "react";
import { graphql, navigate, Link } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { PutIn, TargetPicker, api, message, useInventory } from "@dlab5/inventory/react";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { validItem } from "../utils/idCard";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";

// The card of a label (darkfactory ADR 0021, amended 2026-12-08). A DHC
// label's QR opens /T/<code>; the hosting rewrites it here, as /t/?c=<code>.
// A device's card says what it is, where it is and what it is linked to; a
// room's, what is in it, with Put in; a blank label is bound on the spot.
// /t/?u=<unitId> and /t/?b=<boxId> open a card from a list.

const codeOf = (location) => {
  const q = new URLSearchParams(location?.search || "");
  const fromPath = (location?.pathname || "").match(/\/t\/([0-9a-z]{6})\/?$/i);
  return { code: q.get("c") || (fromPath ? fromPath[1] : ""), u: q.get("u") || "", b: q.get("b") || "" };
};

/** A room's ID card in the twin: its local id, when the IRI is the home's. */
const roomItem = (iri) => {
  const id = String(iri || "").replace(/[#/]$/, "").split(/[#/]/).pop();
  return validItem(id) ? id : "";
};

function Codes({ codes }) {
  const own = (codes || []).filter((c) => c.kind === "m5");
  if (!own.length) return null;
  return <span className="invp-code">{own.map((c) => `DHC ${c.value}`).join(" · ")}</span>;
}

function UnitCard({ tenantId, id }) {
  const { t } = useTranslation();
  const inv = useInventory();
  const m = React.useMemo(() => api(inv), [inv]);
  const [d, setD] = React.useState(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => { m.unit(tenantId, id).then(setD).catch((e) => setError(message(e))); }, [m, tenantId, id]);
  if (error) return <p className="ov-err">{error}</p>;
  if (!d) return <p className="ov-dim">…</p>;
  const u = d.unit;
  const path = (d.path || []).map((p) => p.name).join(" · ");
  return (
    <div className="invp-card">
      <h2>{u.name || d.article?.name || u.serial || u.id}</h2>
      <Codes codes={d.codes} />
      <dl className="invp-kv">
        {u.name && d.article && <><dt>{t("inv.col.article", { defaultValue: "Article" })}</dt><dd>{d.article.name}</dd></>}
        {d.article?.manufacturer && <><dt>{t("inv.cat.maker", { defaultValue: "Manufacturer" })}</dt><dd>{d.article.manufacturer}{d.article.mpn ? ` · ${d.article.mpn}` : ""}</dd></>}
        <dt>{t("inv.col.serial", { defaultValue: "Serial number" })}</dt><dd className="invp-code">{u.serial || "—"}</dd>
        <dt>{t("inv.col.state", { defaultValue: "State" })}</dt><dd>{t(`state.${u.state}`, { defaultValue: u.state })}</dd>
        <dt>{t("inv.home", { defaultValue: "Home" })}</dt><dd>{d.space?.name || "—"}</dd>
        <dt>{t("inv.col.place", { defaultValue: "Place" })}</dt>
        <dd>{d.box ? <Link className="ov-link" to={`/t/?b=${d.box.id}`}>{path || d.box.name}</Link> : path || u.location || "—"}</dd>
        {d.parent && <><dt>{t("inv.in", { defaultValue: "In" })}</dt><dd><Link className="ov-link" to={`/t/?u=${d.parent.id}`}>{d.parent.name || d.parent.articleName}</Link></dd></>}
      </dl>
      {d.children?.length > 0 && (
        <>
          <h3>{t("inv.inside", { defaultValue: "Inside" })}</h3>
          <ul className="inv-list">{d.children.map((c) => <li key={c.id}><Link className="ov-link" to={`/t/?u=${c.id}`}>{c.name || c.articleName}</Link></li>)}</ul>
        </>
      )}
      {(d.links?.length > 0 || d.linkedBy?.length > 0) && (
        <>
          <h3>{t("inv.links", { defaultValue: "Linked" })}</h3>
          <ul className="inv-list">
            {d.links.map((l) => <li key={`a${l.rel}${l.to.id}`}>{inv.t(`lk.rel.${l.rel}`)} <Link className="ov-link" to={`/t/?u=${l.to.id}`}>{l.to.name || l.to.serial || l.to.id}</Link></li>)}
            {d.linkedBy.map((l) => <li key={`b${l.rel}${l.from.id}`}><Link className="ov-link" to={`/t/?u=${l.from.id}`}>{l.from.name || l.from.serial || l.from.id}</Link> {inv.t(`lk.rel.${l.rel}`)}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

function BoxCard({ tenantId, id, homeId }) {
  const { t } = useTranslation();
  const inv = useInventory();
  const m = React.useMemo(() => api(inv), [inv]);
  const [d, setD] = React.useState(null);
  const [error, setError] = React.useState("");
  const [putIn, setPutIn] = React.useState(false);
  const [round, setRound] = React.useState(0);
  React.useEffect(() => { m.box(tenantId, id).then(setD).catch((e) => setError(message(e))); }, [m, tenantId, id, round]);
  if (error) return <p className="ov-err">{error}</p>;
  if (!d) return <p className="ov-dim">…</p>;
  const b = d.box;
  const item = b.kind === "room" ? roomItem(b.spaceIri) : "";
  const home = b.spaceId || homeId;
  return (
    <div className="invp-card">
      <h2>{b.name}</h2>
      <Codes codes={d.codes} />
      <dl className="invp-kv">
        <dt>{t("inv.kind", { defaultValue: "Kind" })}</dt><dd>{inv.t(`bx.kind.${b.kind}`)}</dd>
        <dt>{t("inv.home", { defaultValue: "Home" })}</dt><dd>{d.space?.name || "—"}</dd>
        {d.path?.length > 0 && <><dt>{t("inv.in", { defaultValue: "In" })}</dt><dd>{[...d.path].reverse().map((p) => p.name).join(" · ")}</dd></>}
      </dl>
      {item && home && <p><Link className="ov-link" to={`/id/?h=${home}&i=${item}`}>{t("inv.roomCard", { defaultValue: "The room in the twin" })}</Link></p>}
      <h3>{t("inv.inside", { defaultValue: "Inside" })} <span className="ov-dim">({d.units.length + d.boxes.length})</span></h3>
      <ul className="inv-list">
        {d.boxes.map((x) => <li key={x.id}><Link className="ov-link" to={`/t/?b=${x.id}`}>{x.name}</Link> <span className="ov-dim">· {inv.t(`bx.kind.${x.kind}`)}</span></li>)}
        {d.units.map((u) => (
          <li key={u.id}><Link className="ov-link" to={`/t/?u=${u.id}`}>{u.name || u.articleName || u.serial}</Link>
            {u.serial && <span className="ov-dim"> · {u.serial}</span>}
            {u.inside?.length > 0 && <span className="ov-dim"> · {u.inside.map((x) => x.name || x.articleName).join(", ")}</span>}</li>
        ))}
        {!d.units.length && !d.boxes.length && <li className="ov-dim">{t("inv.empty", { defaultValue: "Nothing yet." })}</li>}
      </ul>
      {putIn ? (
        <>
          <PutIn tenantId={tenantId} place={{ kind: "box", tenantId, id: b.id, name: b.name }} />
          <button type="button" data-help={t("help.t.stop", { defaultValue: "Stop putting devices in here." })} className="ov-btn ov-btn--ghost" onClick={() => { setPutIn(false); setRound((r) => r + 1); }}>{inv.t("ne.stop")}</button>
        </>
      ) : (
        <button type="button" data-help={t("help.t.putIn", { defaultValue: "Scan devices one after the other to put them in this place." })} className="ov-btn ov-btn--primary" onClick={() => setPutIn(true)}>{t("inv.putIn", { defaultValue: "Put in" })}</button>
      )}
    </div>
  );
}

function ArticleCard({ tenantId, id }) {
  const { t } = useTranslation();
  const inv = useInventory();
  const m = React.useMemo(() => api(inv), [inv]);
  const [d, setD] = React.useState(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => { m.article(tenantId, id).then(setD).catch((e) => setError(message(e))); }, [m, tenantId, id]);
  if (error) return <p className="ov-err">{error}</p>;
  if (!d) return <p className="ov-dim">…</p>;
  return (
    <div className="invp-card">
      <h2>{d.article.name}</h2>
      <Codes codes={d.codes} />
      <p className="ov-dim">{[d.article.manufacturer, d.article.mpn].filter(Boolean).join(" · ")}</p>
      <h3>{t("inv.cat.count", { defaultValue: "Devices" })}</h3>
      <ul className="inv-list">
        {d.units.filter((u) => u.state !== "retired").map((u) => (
          <li key={u.id}><Link className="ov-link" to={`/t/?u=${u.id}`}>{u.name || u.serial || u.id}</Link>
            {(u.place || u.location) && <span className="ov-dim"> · {u.place || u.location}</span>}</li>
        ))}
      </ul>
    </div>
  );
}

/** A blank label: say which device or place it is on. */
function Bind({ tenantId, code, onBound }) {
  const { t } = useTranslation();
  const inv = useInventory();
  const m = React.useMemo(() => api(inv), [inv]);
  return (
    <div className="invp-card">
      <h2>{t("inv.blank.title", { defaultValue: "A new label" })} <span className="invp-code">DHC {code}</span></h2>
      <p className="ov-dim">{t("inv.blank.how", { defaultValue: "Which device or place is it on? Scan something of it that has a label, or find it." })}</p>
      <TargetPicker tenantId={tenantId} kinds={["unit", "box"]}
        onPick={async (x) => { await m.bindCode(x.tenantId || tenantId, code, x.kind, x.id); onBound(x); }} />
    </div>
  );
}

function Card({ code, u, b }) {
  const { t } = useTranslation();
  const inv = useInventory();
  const s = useInvScope();
  const m = React.useMemo(() => api(inv), [inv]);
  const [r, setR] = React.useState(null);
  const [error, setError] = React.useState("");
  const [round, setRound] = React.useState(0);
  const tenant = s.here?.orgId || "";

  React.useEffect(() => {
    if (!code) return;
    setR(null); setError("");
    m.resolve(code).then(setR).catch((e) => setError(message(e)));
  }, [m, code, round]);

  if (s.orgs === null) return <p className="ov-dim">…</p>;
  if (u || b) {
    if (!tenant) return <p className="ov-err">{t("inv.pickHome", { defaultValue: "Choose a home first." })}</p>;
    return u ? <UnitCard tenantId={tenant} id={u} /> : <BoxCard tenantId={tenant} id={b} homeId={s.here?.homeId} />;
  }
  if (!code) return <p className="ov-dim">{t("inv.noCode", { defaultValue: "No code here." })} <Link className="ov-link" to="/scan/">{t("inv.scan", { defaultValue: "Scan" })}</Link></p>;
  if (error) return <p className="ov-err">{error}</p>;
  if (!r) return <p className="ov-dim">…</p>;
  switch (r.status) {
    case "unit": return <UnitCard tenantId={r.tenantId} id={r.id} />;
    case "box": return <BoxCard tenantId={r.tenantId} id={r.id} homeId={s.here?.homeId} />;
    case "article": return <ArticleCard tenantId={r.tenantId} id={r.id} />;
    case "blank": return <Bind tenantId={r.tenantId} code={r.code.value} onBound={() => setRound((x) => x + 1)} />;
    case "foreign": return <p className="ov-dim">{inv.t("sc.foreign", { system: inv.systemName?.(r.system) ?? r.system })}</p>;
    default: return <p className="ov-err">{inv.t("ne.unknown")}</p>;
  }
}

const TPage = ({ location }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  const { code, u, b } = codeOf(location);
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const back = `${location.pathname}${location.search || ""}`;
      navigate(`/signin?redirect=${encodeURIComponent(back)}`);
    }
  }, [isLoading, isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <OverviewShell active="inventory" title={t("inv.card", { defaultValue: "Label" })}>
      <div className="ov-page invp-phone">
        {isAuthenticated && <InvScope><Card code={code} u={u} b={b} /></InvScope>}
        <p><Link className="ov-link" to="/scan/">{t("inv.scanNext", { defaultValue: "Scan another" })}</Link> · <Link className="ov-link" to="/inventory/">{t("inventory.title", { defaultValue: "Inventory" })}</Link></p>
      </div>
    </OverviewShell>
  );
};

export default TPage;

export const query = graphql`
  query TCardQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
