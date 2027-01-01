import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { ScenariosApp } from "../scenarios/ScenariosApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/spaces.css";
import "../styles/boards.css";
import "../styles/circuits.css";
import "../styles/scenarios.css";

// Scenarios: to-be designs from a template on top of the as-is, compared side by
// side and copied into the next round (darkfactory ADR 0036).

function Scenarios() {
  const s = useInvScope();
  return <ScenariosApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const ScenariosPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="scenarios" title={t("sc.title")}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("sc.title")}</h1>
          <p className="ov-dim">{t("sc.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Scenarios />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default ScenariosPage;

export const query = graphql`
  query ScenariosPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
