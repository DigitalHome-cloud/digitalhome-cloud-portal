import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { InvScope, useInvScope } from "../components/inventory/InvScope";
import { useAuth } from "../context/AuthContext";
import { BoardsApp } from "../boards/BoardsApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/inv.css";
import "../styles/spaces.css";
import "../styles/boards.css";

// Electrical boards (darkfactory ADR 0027): the active home's main board,
// sub-boards and meter cabinet, by the norm of its country; saved into a
// planning option, live once it is promoted on Configurations.

function Boards() {
  const s = useInvScope();
  return <BoardsApp home={s?.here || null} smartHomeId={s?.smartHomeId || ""} />;
}

const BoardsPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);
  return (
    <OverviewShell active="boards" title={t("bd.title", { defaultValue: "Electrical boards" })}>
      <div className="ov-page ov-page--wide">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("bd.title", { defaultValue: "Electrical boards" })}</h1>
          <p className="ov-dim">{t("bd.intro")}</p>
        </div>
        {isAuthenticated && (
          <InvScope>
            <Boards />
          </InvScope>
        )}
      </div>
    </OverviewShell>
  );
};

export default BoardsPage;

export const query = graphql`
  query BoardsPageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
