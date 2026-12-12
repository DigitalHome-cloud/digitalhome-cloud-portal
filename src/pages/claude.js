import * as React from "react";
import { graphql, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import OverviewShell from "../components/OverviewShell";
import { useAuth } from "../context/AuthContext";
import outputs from "../amplify_outputs.json";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/claude.css";

// Link Claude AI (darkfactory ADR 0022): how to add digitalhome.cloud to
// claude.ai as a connector. The connector's URL is this branch's MCP server,
// published by the core backend as custom.mcp_url in amplify_outputs.json.

const MCP_URL = outputs?.custom?.mcp_url || "";
const CLIENT_ID = outputs?.custom?.mcp_client_id || "";

function Copy({ text, t }) {
  const [done, setDone] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      /* the text is there to select by hand */
    }
  };
  return (
    <button type="button" className="ov-btn ov-btn--ghost" onClick={copy}>
      {done ? t("cl.copied") : t("cl.copy")}
    </button>
  );
}

const ClaudePage = () => {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);

  return (
    <OverviewShell active="claude" title={t("cl.title")}>
      <div className="ov-page cl">
        <div className="ov-page-head">
          <h1 className="ov-page-title">{t("cl.title")}</h1>
          <p className="ov-dim">{t("cl.intro")}</p>
        </div>

        <section className="cl-card">
          <h2>{t("cl.url")}</h2>
          {MCP_URL ? (
            <div className="cl-url">
              <code>{MCP_URL}</code>
              <Copy text={MCP_URL} t={t} />
            </div>
          ) : (
            <p className="ov-err">{t("cl.noUrl")}</p>
          )}
        </section>

        <section className="cl-card">
          <h2>{t("cl.steps")}</h2>
          <ol className="cl-steps">
            <li>{t("cl.step1")}</li>
            <li>{t("cl.step2")}</li>
            <li>{t("cl.step3")}</li>
            <li>{t("cl.step4")}</li>
            <li>{t("cl.step5")}</li>
          </ol>
        </section>

        <section className="cl-card">
          <h2>{t("cl.what")}</h2>
          <ul className="cl-list">
            <li>{t("cl.what1")}</li>
            <li>{t("cl.what2")}</li>
            <li>{t("cl.what3")}</li>
            <li>{t("cl.what4")}</li>
          </ul>
        </section>

        {CLIENT_ID && (
          <details className="cl-card cl-more">
            <summary>{t("cl.advanced")}</summary>
            <p className="ov-dim">{t("cl.clientHelp")}</p>
            <div className="cl-url">
              <code>{CLIENT_ID}</code>
              <Copy text={CLIENT_ID} t={t} />
            </div>
          </details>
        )}

        <p className="ov-dim cl-note">{t("cl.disconnect")}</p>
      </div>
    </OverviewShell>
  );
};

export default ClaudePage;

export const query = graphql`
  query ClaudePageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
