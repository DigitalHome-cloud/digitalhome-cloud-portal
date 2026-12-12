import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { CircuitsApp } from "../circuits/CircuitsApp";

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

// Circuits: a simplified block editor for what hangs on each circuit (board → RCD →
// circuit → end points), from the devices of the configuration and generic parts
// of the function vocabulary; saved into a planning option, as on Boards.

function Circuits() {
  const s = useInvScope();
  return <CircuitsApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const CircuitsPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="circuits" title={t("cc.title")}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("cc.title")}</h1>
          <p className="ov-dim">{t("cc.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Circuits />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default CircuitsPage;

export const query = graphql`
  query CircuitsPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
