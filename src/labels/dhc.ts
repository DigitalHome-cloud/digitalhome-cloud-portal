/**
 * What the label pages copied from Maker-5 (ADR 0024) need of DigitalHome.Cloud:
 * the labels API, our codes' URL and mark, and the homes and organisations a
 * person keeps (to mint a code for a QR on a designed label).
 */
import { inventoryClient, labelsClient, myOrganisations } from "../utils/inventory";

export type Family = "m5" | "dhc";

export const readLabels = <T,>(op: string, args: Record<string, unknown> = {}) => labelsClient.read(op, args) as Promise<T>;
export const changeLabelsApi = <T,>(op: string, args: Record<string, unknown> = {}) => labelsClient.change(op, args) as Promise<T>;

/** Our code's QR: HTTPS://<this Portal's host>/T/<code>, as @dlab5/inventory's labels print it. */
export const labelUrl = (code: string) =>
  `HTTPS://${(typeof window === "undefined" ? "portal.digitalhome.cloud" : window.location.host).toUpperCase()}/T/${code}`;
export const markOf = (f?: Family) => (f === "m5" ? "M5" : "DHC");

export interface KeptHome { homeId: string; name: string; orgId: string }

/** The homes a person keeps (their own, and every home of an organisation they administer). */
export async function keptHomes(): Promise<KeptHome[]> {
  const orgs = (await myOrganisations()) as Array<{ orgId: string; role: string; homes?: Array<{ homeId: string; smartHomeId: string; owned?: boolean }> }>;
  const out: KeptHome[] = [];
  for (const o of orgs) for (const h of o.homes ?? []) if (o.role === "admin" || h.owned) out.push({ homeId: h.homeId, name: h.smartHomeId, orgId: o.orgId });
  return out;
}

/** A fresh DHC code of a home, for a QR on a designed label; bound later by scanning it. */
export async function mintCode(homeId: string): Promise<string> {
  const got = (await inventoryClient.change("mintCodes", { homeId, n: 1 })) as Array<{ code: string }>;
  return got[0].code;
}
