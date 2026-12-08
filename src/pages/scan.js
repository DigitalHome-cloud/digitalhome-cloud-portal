import * as React from "react";
import { graphql, navigate, Link } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { CameraScanner, LinkTo, PutIn, TakeOut, api, message, useInventory } from "@dlab5/inventory/react";
import OverviewShell from "../components/OverviewShell";
import { InvScope, ScopeGate, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";

// The scanner (darkfactory ADR 0021, amended 2026-12-08; the flows are
// @dlab5/inventory/react's, as in Maker-5): Identify opens a label's card;
// Put in files devices into a room, a cabinet or another device; Take out
// takes them out; Link to says what powers, connects or serves what.

const MODES = [
  ["identify", "inv.mode.identify", "Identify", "Scan a label to open its card: a device, a place or an article."],
  ["put", "inv.mode.put", "Put in", "Scan a place, then the devices that go in it."],
  ["out", "inv.mode.out", "Take out", "Scan devices to take them out of their place."],
  ["link", "inv.mode.link", "Link to", "Say what powers, connects or serves what: scan one device, then the other."],
];

function Identify() {
  const inv = useInventory();
  const m = React.useMemo(() => api(inv), [inv]);
  const [error, setError] = React.useState("");
  const [round, setRound] = React.useState(0);
  const found = async (raw) => {
    setError("");
    try {
      const r = await m.resolve(raw);
      if (r.status === "foreign") throw new Error(inv.t("sc.foreign", { system: inv.systemName?.(r.system) ?? r.system }));
      if (r.status === "unknown") throw new Error(inv.t("ne.unknown"));
      navigate(`/t/?c=${encodeURIComponent(r.code.value)}`);
    } catch (e) { setError(message(e)); setRound((x) => x + 1); }
  };
  return (
    <>
      <CameraScanner key={round} auto onFound={(raw) => void found(raw)} />
      {error && <p className="ov-err" role="alert">{error}</p>}
    </>
  );
}

function Modes({ mode, setMode }) {
  const { t } = useTranslation();
  const { here } = useInvScope();
  return (
    <>
      <div className="inv-seg" role="tablist">
        {MODES.map(([id, key, fallback, help]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id}
            data-help={t(`help.scan.${id}`, { defaultValue: help })}
            className={`inv-seg__option${mode === id ? " inv-seg__option--on" : ""}`} onClick={() => setMode(id)}>
            {t(key, { defaultValue: fallback })}</button>
        ))}
      </div>
      <div style={{ marginTop: "0.8rem" }}>
        {mode === "identify" && <Identify />}
        {mode === "put" && <PutIn tenantId={here.orgId} />}
        {mode === "out" && <TakeOut tenantId={here.orgId} />}
        {mode === "link" && <LinkTo />}
      </div>
    </>
  );
}

const ScanPage = ({ location }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  const fromUrl = new URLSearchParams(location?.search || "").get("mode");
  const [mode, setModeState] = React.useState(MODES.some(([id]) => id === fromUrl) ? fromUrl : "identify");
  const setMode = (id) => { setModeState(id); navigate(id === "identify" ? location.pathname : `${location.pathname}?mode=${id}`, { replace: true }); };
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate(`/signin?redirect=${encodeURIComponent("/scan/")}`);
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="scan" title={t("inv.scan", { defaultValue: "Scan" })}>
      <div className="ov-page invp-phone">
        <h1 className="ov-page-title">{t("inv.scan", { defaultValue: "Scan" })}</h1>
        {isAuthenticated && <InvScope><ScopeGate><Modes mode={mode} setMode={setMode} /></ScopeGate></InvScope>}
        <p><Link className="ov-link" to="/inventory/">{t("inventory.title", { defaultValue: "Inventory" })}</Link></p>
      </div>
    </OverviewShell>
  );
};

export default ScanPage;

export const query = graphql`
  query ScanPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
