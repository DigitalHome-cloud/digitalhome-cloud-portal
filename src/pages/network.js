import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { NetworkApp } from "../network/NetworkApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/spaces.css";
import "../styles/boards.css";
import "../styles/capture.css";
import "../styles/circuits.css";
import "../styles/network.css";

// Network: the home's LAN as the configuration holds it (subnet, DHCP range,
// each device's address, who hangs on whom, the cabinet), beside the edge's
// latest scan; edits go into a planning option (darkfactory ADR 0032).

function Network() {
  const s = useInvScope();
  return <NetworkApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const NetworkPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="network" title={t("nw.title")}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("nw.title")}</h1>
          <p className="ov-dim">{t("nw.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Network />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default NetworkPage;

export const query = graphql`
  query NetworkPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
