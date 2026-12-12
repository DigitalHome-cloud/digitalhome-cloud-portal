import * as React from "react";
import { graphql } from "gatsby";
import { CaptureApp } from "../capture/CaptureApp";

import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "../styles/overview.css";
import "../styles/capture.css";

// Recording a home's as-is on a phone (darkfactory ADR 0029): /c/?k=<token>,
// opened from the QR code on Configurations. The token is the only
// credential: no sign-in, one home, until it expires or is withdrawn.

const tokenOf = (location) => new URLSearchParams(location?.search || "").get("k") || "";

const CapturePage = ({ location }) => {
  const [token, setToken] = React.useState(null);
  React.useEffect(() => setToken(tokenOf(location)), [location]);
  if (token === null) return <div className="ov idc cap" />;
  return <CaptureApp token={token} />;
};

export default CapturePage;

export const Head = () => (
  <>
    <title>Walk · DigitalHome.Cloud</title>
    <meta name="robots" content="noindex" />
    <meta name="referrer" content="no-referrer" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  </>
);

export const query = graphql`
  query CapturePageQuery($language: String!) {
    locales: allLocale(filter: { language: { eq: $language } }) {
      edges { node { ns data language } }
    }
  }
`;
