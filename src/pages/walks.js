import * as React from "react";
import { graphql, navigate } from "gatsby";
import OverviewShell from "../components/OverviewShell";
import { HomeBar, NoHomeId, useHomeId } from "../components/HomeConfigurations";
import { CaptureWalks } from "../capture/CaptureWalks";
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
import "../styles/capture.css";

// /walks: walk through the active home with a phone (darkfactory ADR 0029), at
// any step: to record what is there, to plan, while building, in operation.
// ?stage= names the walk after the step it was started from, ?from= is the
// planning option whose rooms it uses.
const WalksPage = ({ location }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const home = useHomeId();
  const q = new URLSearchParams(location?.search ?? "");

  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate("/signin");
  }, [isLoading, isAuthenticated]);

  return (
    <OverviewShell active="walks" title="Walkthrough">
      <div className="ov-page ov-page--wide">
        <HomeBar home={home} />
        {!home.homeId && <NoHomeId home={home} />}
        {isAuthenticated && home.homeId && (
          <CaptureWalks key={home.homeId} homeId={home.homeId} stage={q.get("stage") ?? ""} from={q.get("from") ?? ""} />
        )}
      </div>
    </OverviewShell>
  );
};

export default WalksPage;

export const query = graphql`
  query WalksPageQuery($language: String!) {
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
