import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { LabelsApp } from "../labels/LabelsApp";
import { BoardLabels } from "../labels/BoardLabels";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/labels.css";

// Labels (darkfactory ADR 0024): every label is made here. The designer, its
// symbols and the one print queue are Maker-5's (copied); the board labels are
// built from the active home's configuration, as the pro edge built them.

function Board() {
  const s = useInvScope();
  return <BoardLabels home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const LabelsPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="labels" title={t("lb2.title", { defaultValue: "Labels" })}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("lb2.title", { defaultValue: "Labels" })}</h1>
        </div>
        {isAuthenticated && (
          <InvScope>
            <LabelsApp board={<Board />} />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default LabelsPage;

export const query = graphql`
  query LabelsPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
