import * as React from "react";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { InventoryProvider } from "@dlab5/inventory/react";
import { useAuth } from "../../context/AuthContext";
import { useSmartHome } from "../../context/SmartHomeContext";
import { SYSTEM_NAMES, homeIn, inventoryClient, labelUrl, myOrganisations } from "../../utils/inventory";

import "@dlab5/inventory/labels.css";
import "../../styles/inv.css";

/**
 * Where the inventory pages stand: the person's organisations, and the active
 * home with the organisation that owns it (its catalogue is the tenant). Gives
 * @dlab5/inventory/react its client: a call for the active home's organisation
 * carries the homeId (an owner's rights are their homes'); any other
 * organisation's, its orgId.
 */
const Ctx = React.createContext(null);
export const useInvScope = () => React.useContext(Ctx);

export function InvScope({ children }) {
  const { i18n } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { activeHome } = useSmartHome();
  const [orgs, setOrgs] = React.useState(null);
  const [error, setError] = React.useState("");
  const [round, setRound] = React.useState(0);

  React.useEffect(() => {
    if (!isAuthenticated) return;
    let gone = false;
    myOrganisations()
      .then((o) => { if (!gone) { setOrgs(o || []); setError(""); } })
      .catch((e) => { if (!gone) { setOrgs([]); setError(e.message); } });
    return () => { gone = true; };
  }, [isAuthenticated, round]);

  const here = React.useMemo(() => homeIn(orgs, activeHome?.id), [orgs, activeHome?.id]);
  const inv = React.useMemo(() => ({
    client: inventoryClient,
    scope: (tenantId) => (here && tenantId === here.orgId ? { homeId: here.homeId } : { orgId: tenantId }),
    lang: (i18n.language || "en").slice(0, 2),
    labelUrl,
    mark: () => "DHC",
    systemName: (s) => SYSTEM_NAMES[s] || s,
  }), [here, i18n.language]);

  const value = React.useMemo(() => ({
    orgs, here, error, smartHomeId: activeHome?.id || "",
    admin: here?.role === "admin",
    reload: () => setRound((r) => r + 1),
  }), [orgs, here, error, activeHome?.id]);

  return (
    <Ctx.Provider value={value}>
      <InventoryProvider value={inv}>{children}</InventoryProvider>
    </Ctx.Provider>
  );
}

/** What a page shows while the organisations load, or when the active home has none. */
export function ScopeGate({ children }) {
  const { t } = useTranslation();
  const s = useInvScope();
  if (s.orgs === null) return <p className="ov-dim">{t("inventory.loading", { defaultValue: "Loading…" })}</p>;
  if (s.error) return <p className="ov-err">{s.error}</p>;
  if (!s.here) {
    return (
      <p className="ov-dim">
        {s.smartHomeId
          ? t("inv.noHome", { defaultValue: "This home has no inventory yet: open it once in Configurations, so it gets its id." })
          : t("inv.pickHome", { defaultValue: "Choose a home first." })}
      </p>
    );
  }
  return children;
}
