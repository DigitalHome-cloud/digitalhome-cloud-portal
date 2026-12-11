import * as React from "react";
import { graphql, navigate, Link } from "gatsby";
import OverviewShell from "../components/OverviewShell";
import DeviceCatalogue from "../components/DeviceCatalogue";
import { InvScope, ScopeGate, useInvScope } from "../components/inventory/InvScope";
import { CatalogueTab, DevicesTab, LabelsTab, PlacesTab } from "../components/inventory/Tabs";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { useAuth } from "../context/AuthContext";

import "@fontsource/ibm-plex-sans/300.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "../styles/overview.css";
import "../styles/inventory.css";

// Inventory (darkfactory ADR 0021, amended 2026-12-08): the devices of the
// active home, the catalogue its organisation keeps for all its homes, the
// rooms and areas of the twin as places, their labels — and the Marketplace,
// where catalogue articles can come from. "catalogue" stays the Marketplace's
// tab id (the rail's Catalog entry links to it).
const TABS = [
  ["inventory", "inventory.tab.inventory", "Devices"],
  ["articles", "inv.tab.articles", "Catalogue"],
  ["places", "inv.tab.places", "Places"],
  ["labels", "inv.tab.labels", "Labels"],
  ["catalogue", "inventory.tab.catalogue", "Marketplace"],
];

function Where() {
  const { t } = useTranslation();
  const s = useInvScope();
  if (!s?.here) return null;
  return (
    <p className="ov-dim">
      {s.here.smartHomeId} · {s.here.orgName}{" "}
      <Link className="ov-link" to="/organisation/">{t("inv.org.open", { defaultValue: "Organisation" })}</Link>{" · "}
      <Link className="ov-link" to="/scan/">{t("inv.scan", { defaultValue: "Scan" })}</Link>
    </p>
  );
}

const TAB_IDS = TABS.map(([id]) => id);

const InventoryPage = ({ location }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  // ?tab=catalogue opens the catalogue (the rail's Catalog entry); the URL
  // follows the tab, so a reload or a shared link stays on it.
  const fromUrl = new URLSearchParams(location?.search || "").get("tab");
  const [tab, setTabState] = React.useState(TAB_IDS.includes(fromUrl) ? fromUrl : "inventory");
  React.useEffect(() => {
    if (TAB_IDS.includes(fromUrl) && fromUrl !== tab) setTabState(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromUrl]);
  const setTab = (id) => {
    setTabState(id);
    navigate(id === "inventory" ? location.pathname : `${location.pathname}?tab=${id}`, { replace: true });
  };

  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);

  return (
    <OverviewShell
      active={tab === "catalogue" ? "catalog" : "inventory"}
      title={t("inventory.title", { defaultValue: "Inventory" })}
    >
      <InvScope>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">
            {t("inventory.title", { defaultValue: "Inventory" })}
          </h1>
          <p className="ov-page-sub">
            {t("inv.subtitle", {
              defaultValue:
                "The devices of your active home, where they are, and the catalogue your organisation keeps for all its homes.",
            })}
          </p>
          <Where />
        </div>

        <div className="ov-tabs" role="tablist">
          {TABS.map(([id, key, fallback]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? "ov-tab ov-tab--active" : "ov-tab"}
              onClick={() => setTab(id)}
            >
              {t(key, { defaultValue: fallback })}
            </button>
          ))}
        </div>

        {tab === "catalogue" ? <DeviceCatalogue /> : (
          <ScopeGate>
            {tab === "inventory" && <DevicesTab />}
            {tab === "articles" && <CatalogueTab />}
            {tab === "places" && <PlacesTab />}
            {tab === "labels" && <LabelsTab />}
          </ScopeGate>
        )}
      </div>
      </InvScope>
    </OverviewShell>
  );
};

export default InventoryPage;

export const query = graphql`
  query InventoryPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges {
        node {
          ns
          data
          language
        }
      }
    }
  }
`;
