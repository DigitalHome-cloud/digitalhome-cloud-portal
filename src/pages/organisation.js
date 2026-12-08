import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { useAuth } from "../context/AuthContext";
import { orgs as api, myOrganisations, inventoryClient as inv } from "../utils/inventory";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";

// Organisations (darkfactory ADR 0021, amended 2026-12-08): a
// rec:Organization owns homes and keeps one catalogue for all of them. Its
// admins keep the catalogue and every home; a home's owners keep their home.
// Everyone starts with a personal one; a company or a department is made here.

const CLASSES = [
  ["rec:Organization", "inv.org.class.org", "Organisation"],
  ["rec:Company", "inv.org.class.company", "Company"],
  ["rec:Department", "inv.org.class.department", "Department"],
];

/**
 * The organisation's link to Maker-5 (darkfactory ADR 0023): its admins link
 * it with a code a Maker-5 admin approves, then the articles marked "kept in
 * step" stay the same in both, every 15 minutes or now.
 */
function Maker5Link({ orgId }) {
  const { t } = useTranslation();
  const [link, setLink] = React.useState(undefined);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState(null);
  const load = React.useCallback(() => inv.change("linkStatus", { orgId }).then(setLink).catch((e) => setError(e.message)), [orgId]);
  React.useEffect(() => { load(); }, [load]);
  // while a code waits for its approval, ask every 5 seconds
  React.useEffect(() => {
    if (link?.status !== "pending") return undefined;
    const id = setInterval(() => inv.change("linkPoll", { orgId }).then(setLink).catch((e) => { setError(e.message); setLink(null); }), 5000);
    return () => clearInterval(id);
  }, [link?.status, orgId]);
  const run = async (fn) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const when = (iso) => (iso ? new Date(iso).toLocaleString() : "—");
  const last = result || link?.lastResult;
  return (
    <>
      <h3>{t("inv.link.title", { defaultValue: "Linked systems" })}</h3>
      {link === undefined ? <p className="ov-dim">…</p> : !link ? (
        <div className="invp-row">
          <span className="ov-dim">{t("inv.link.none", { defaultValue: "Maker-5: not linked. Linked, the articles you mark stay the same in both." })}</span>
          <button type="button" className="ov-btn ov-btn--ghost" disabled={busy}
            data-help={t("help.link.start", { defaultValue: "Get a code for Maker-5; an admin of the Maker-5 organisation approves it there, with two-step sign-in." })}
            onClick={() => run(async () => setLink(await inv.change("linkStart", { orgId })))}>{t("inv.link.start", { defaultValue: "Link Maker-5" })}</button>
        </div>
      ) : link.status === "pending" ? (
        <div>
          <p>{t("inv.link.code", { defaultValue: "Approve this code in Maker-5:" })} <strong className="invp-code">{link.userCode}</strong></p>
          <div className="invp-row">
            {link.verifyUrl && <a className="ov-btn ov-btn--primary" href={link.verifyUrl} target="_blank" rel="noreferrer">{t("inv.link.open", { defaultValue: "Open Maker-5" })}</a>}
            <button type="button" className="ov-btn ov-btn--ghost" disabled={busy} onClick={() => run(async () => { await inv.change("unlink", { orgId }); setLink(null); })}>{t("inventory.action.cancel", { defaultValue: "Cancel" })}</button>
          </div>
          <p className="ov-dim">{t("inv.link.waiting", { defaultValue: "Waiting for the approval…" })}</p>
        </div>
      ) : (
        <div>
          <p>Maker-5 · {t("inv.link.linked", { defaultValue: "linked" })} {when(link.linkedAt)} · {t("inv.link.last", { defaultValue: "last sync" })} {when(result?.lastSync || link.lastSync)}</p>
          {last && <p className="ov-dim">{t("inv.link.result", { defaultValue: "{{pulled}} taken in, {{pushed}} sent, {{kept}} kept here", pulled: last.pulled, pushed: last.pushed, kept: last.kept })}{last.errors?.length ? ` · ${last.errors[0]}` : ""}</p>}
          <div className="invp-row">
            <button type="button" className="ov-btn ov-btn--ghost" disabled={busy}
              data-help={t("help.link.sync", { defaultValue: "Exchange the articles kept in step now, instead of waiting for the next run (every 15 minutes)." })}
              onClick={() => run(async () => { setResult(await inv.change("syncNow", { orgId })); })}>{t("inv.link.sync", { defaultValue: "Sync now" })}</button>
            <button type="button" className="ov-btn ov-btn--danger" disabled={busy}
              data-help={t("help.link.unlink", { defaultValue: "Stop keeping articles in step. Both catalogues stay as they are; revoke the link in Maker-5 too." })}
              onClick={() => run(async () => { await inv.change("unlink", { orgId }); setLink(null); setResult(null); })}>{t("inv.link.unlink", { defaultValue: "Unlink" })}</button>
          </div>
        </div>
      )}
      {error && <p className="ov-err" role="alert">{error}</p>}
    </>
  );
}

function OrgPanel({ org, all, onChange }) {
  const { t } = useTranslation();
  const [d, setD] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [name, setName] = React.useState(org.name);
  const [recClass, setRecClass] = React.useState(org.recClass);
  const [email, setEmail] = React.useState("");
  const [round, setRound] = React.useState(0);
  React.useEffect(() => { api.read("org", { orgId: org.orgId }).then(setD).catch((e) => setError(e.message)); }, [org.orgId, round]);

  const run = async (fn) => {
    setBusy(true); setError("");
    try { await fn(); setRound((r) => r + 1); onChange(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const admin = d?.admin;
  const targets = all.filter((o) => o.orgId !== org.orgId && o.role === "admin");

  return (
    <div className="invp-card">
      <div className="invp-row" style={{ justifyContent: "space-between" }}>
        <h2>{org.name}</h2>
        <span className="ov-pill">{t(`inv.org.role.${org.role}`, { defaultValue: org.role })}</span>
      </div>
      <p className="ov-dim">{CLASSES.find(([c]) => c === org.recClass)?.[2] || org.recClass}{org.personalOf && org.personalOf !== "platform" ? ` · ${t("inv.org.personal", { defaultValue: "your own" })}` : ""} · <span className="invp-code">{org.orgId}</span></p>
      {admin && (
        <div className="inv-form">
          <input className="ov-input" value={name} onChange={(e) => setName(e.target.value)} aria-label={t("inv.cat.name", { defaultValue: "Name" })} />
          <select className="inv-select" value={recClass} onChange={(e) => setRecClass(e.target.value)}>
            {CLASSES.map(([c, key, fb]) => <option key={c} value={c}>{t(key, { defaultValue: fb })}</option>)}
          </select>
          <button type="button" data-help={t("help.org.save", { defaultValue: "Save the organisation's name and kind." })} className="ov-btn ov-btn--ghost" disabled={busy || (name === org.name && recClass === org.recClass) || !name.trim()}
            onClick={() => run(() => api.change("update", { orgId: org.orgId, name: name.trim(), recClass }))}>{t("inv.save", { defaultValue: "Save" })}</button>
        </div>
      )}

      <h3>{t("inv.org.homes", { defaultValue: "Homes" })}</h3>
      <table className="invp-table">
        <tbody>
          {(d?.homes || org.homes || []).map((h) => (
            <tr key={h.homeId}>
              <td>{h.smartHomeId}{h.city && <span className="ov-dim"> · {h.city}</span>}</td>
              <td className="ov-dim">{h.owned ? t("inv.org.owned", { defaultValue: "yours" }) : ""}</td>
              <td>
                {admin && targets.length > 0 && (
                  <select className="inv-select" value="" disabled={busy} aria-label={t("inv.org.move", { defaultValue: "Move to…" })}
                    onChange={(e) => e.target.value && run(() => api.change("moveHome", { homeId: h.homeId, orgId: e.target.value }))}>
                    <option value="">{t("inv.org.move", { defaultValue: "Move to…" })}</option>
                    {targets.map((o) => <option key={o.orgId} value={o.orgId}>{o.name}</option>)}
                  </select>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {admin && (
        <>
          <h3>{t("inv.org.members", { defaultValue: "Members" })}</h3>
          <table className="invp-table">
            <tbody>
              {(d?.members || []).map((m) => (
                <tr key={m.sub}>
                  <td>{m.email || m.sub}</td>
                  <td>
                    <select className="inv-select" value={m.role} disabled={busy}
                      onChange={(e) => run(() => api.change("setRole", { orgId: org.orgId, sub: m.sub, role: e.target.value }))}>
                      <option value="admin">{t("inv.org.role.admin", { defaultValue: "admin" })}</option>
                      <option value="member">{t("inv.org.role.member", { defaultValue: "member" })}</option>
                    </select>
                  </td>
                  <td><button type="button" data-help={t("help.org.remove", { defaultValue: "Remove this person from the organisation; their own homes stay theirs." })} className="ov-btn ov-btn--ghost" disabled={busy}
                    onClick={() => run(() => api.change("removeMember", { orgId: org.orgId, sub: m.sub }))}>{t("inv.org.remove", { defaultValue: "Remove" })}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="inv-form">
            <input className="ov-input" type="email" placeholder={t("inv.org.email", { defaultValue: "E-mail of someone signed up" })} value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="button" data-help={t("help.org.add", { defaultValue: "Add someone who has signed up, by their e-mail, as a member." })} className="ov-btn ov-btn--ghost" disabled={busy || !email.trim()}
              onClick={() => run(async () => { await api.change("addMember", { orgId: org.orgId, email: email.trim() }); setEmail(""); })}>{t("inv.org.add", { defaultValue: "Add member" })}</button>
          </div>
          <Maker5Link orgId={org.orgId} />
        </>
      )}
      {error && <p className="ov-err" role="alert">{error}</p>}
    </div>
  );
}

const OrganisationPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  const [list, setList] = React.useState(null);
  const [error, setError] = React.useState("");
  const [name, setName] = React.useState("");
  const [round, setRound] = React.useState(0);
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  React.useEffect(() => {
    if (isAuthenticated) myOrganisations().then(setList).catch((e) => { setError(e.message); setList([]); });
  }, [isAuthenticated, round]);
  const create = async () => {
    setError("");
    try { await api.change("create", { name: name.trim(), recClass: "rec:Company" }); setName(""); setRound((r) => r + 1); }
    catch (e) { setError(e.message); }
  };
  return (
    <OverviewShell active="organisation" title={t("inv.org.title", { defaultValue: "Organisation" })}>
      <div className="ov-page">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("inv.org.title", { defaultValue: "Organisation" })}</h1>
          <p className="ov-page-sub">{t("inv.org.about", { defaultValue: "An organisation owns homes and keeps one catalogue of devices for all of them. Its admins keep the catalogue and every home; a home's owners keep their own home." })}</p>
        </div>
        {list === null ? <p className="ov-dim">…</p> : (
          <div className="invp-grid">
            {list.map((o) => <OrgPanel key={o.orgId} org={o} all={list} onChange={() => setRound((r) => r + 1)} />)}
            <div className="invp-card">
              <h3>{t("inv.org.new", { defaultValue: "A new organisation" })}</h3>
              <div className="inv-form">
                <input className="ov-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("inv.cat.name", { defaultValue: "Name" })} />
                <button type="button" data-help={t("help.org.create", { defaultValue: "Create a new organisation (a company); you are its admin." })} className="ov-btn ov-btn--primary" disabled={!name.trim()} onClick={create}>{t("inv.org.create", { defaultValue: "Create" })}</button>
              </div>
            </div>
          </div>
        )}
        {error && <p className="ov-err" role="alert">{error}</p>}
      </div>
    </OverviewShell>
  );
};

export default OrganisationPage;

export const query = graphql`
  query OrganisationPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
