import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { SpacesApp } from "../spaces/SpacesApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/spaces.css";

// Spaces (darkfactory ADR 0025): the active home's site, buildings, outdoor
// areas, levels and rooms, by the DHC ontology's rules; saved into a planning
// option, live once it is promoted on Configurations.

function Spaces() {
  const s = useInvScope();
  return <SpacesApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const SpacesPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="spaces" title={t("sp.title", { defaultValue: "Spaces" })}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("sp.title", { defaultValue: "Spaces" })}</h1>
          <p className="ov-dim">{t("sp.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Spaces />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default SpacesPage;

export const query = graphql`
  query SpacesPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
