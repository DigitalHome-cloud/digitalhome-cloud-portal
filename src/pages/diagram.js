import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { DiagramApp } from "../diagram/DiagramApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/spaces.css";
import "../styles/boards.css";
import "../styles/labels.css";
import "../styles/diagram.css";

// The single-line diagram: every board of a configuration on its own sheet, in a
// D-LAB-5 frame or one designed on Labels; printed, or downloaded as SVG or DXF.

function Diagram() {
  const s = useInvScope();
  return <DiagramApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const DiagramPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="diagram" title={t("dg.title")}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("dg.title")}</h1>
          <p className="ov-dim">{t("dg.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Diagram />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default DiagramPage;

export const query = graphql`
  query DiagramPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
