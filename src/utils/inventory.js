/**
 * The inventory and the organisations, for the Portal (darkfactory ADR 0021,
 * amended 2026-12-08).
 *
 * An organisation (o-…, a rec:Organization) owns homes and keeps one
 * catalogue for all of them: its articles. A unit is one device, in one home;
 * a place is a room or area of the home's twin, or a cabinet, shelf or box in
 * it. The rules and the store are @dlab5/inventory, shared with Maker-5; the
 * core backend's `inventory` and `organisations` functions answer
 * `inventory(op, args)` / `changeInventory(op, args)` and
 * `organisations(op, args)` / `changeOrganisations(op, args)`.
 *
 * GraphQL strings are written here rather than generated, as utils/market.js.
 */
import { generateClient } from "aws-amplify/api";

const Q = {
  inventory: `query Inventory($op: String!, $args: AWSJSON) { inventory(op: $op, args: $args) }`,
  changeInventory: `mutation ChangeInventory($op: String!, $args: AWSJSON) { changeInventory(op: $op, args: $args) }`,
  organisations: `query Organisations($op: String!, $args: AWSJSON) { organisations(op: $op, args: $args) }`,
  changeOrganisations: `mutation ChangeOrganisations($op: String!, $args: AWSJSON) { changeOrganisations(op: $op, args: $args) }`,
  labels: `query Labels($op: String!, $args: AWSJSON) { labels(op: $op, args: $args) }`,
  changeLabels: `mutation ChangeLabels($op: String!, $args: AWSJSON) { changeLabels(op: $op, args: $args) }`,
};

async function call(field, op, args = {}) {
  try {
    const r = await generateClient().graphql({ query: Q[field], variables: { op, args: JSON.stringify(args) } });
    // the functions answer JSON.stringify(...) into an AWSJSON field, which
    // AppSync encodes once more: unwrap until it is no longer a string
    let out = r.data[field];
    while (typeof out === "string") out = JSON.parse(out);
    return out;
  } catch (e) {
    // AppSync answers a refusal as errors[]; show its sentence, not the wrapper
    const msg = e?.errors?.[0]?.message || e?.message || String(e);
    throw new Error(msg);
  }
}

/** The client @dlab5/inventory/react's components call. */
export const inventoryClient = {
  read: (op, args) => call("inventory", op, args),
  change: (op, args) => call("changeInventory", op, args),
};
export const orgs = {
  read: (op, args) => call("organisations", op, args),
  change: (op, args) => call("changeOrganisations", op, args),
};

/** The person's organisations, each with the homes they see: [{ orgId, name, role, personalOf, homes: [{ homeId, smartHomeId, owned }] }]. */
export const myOrganisations = () => orgs.read("mine");

/** A person's labels (ADR 0024): the print queue, folders and designed labels. */
export const labelsClient = {
  read: (op, args) => call("labels", op, args),
  change: (op, args) => call("changeLabels", op, args),
};

/** The organisation and homeId of a SmartHome ID, from the person's organisations; null when it is not theirs. */
export function homeIn(list, smartHomeId) {
  for (const o of list || []) {
    const h = (o.homes || []).find((x) => x.smartHomeId === smartHomeId);
    if (h) return { orgId: o.orgId, orgName: o.name, role: o.role, homeId: h.homeId, smartHomeId };
  }
  return null;
}

/**
 * The URL a label's QR holds, in capitals so the QR is the smaller
 * alphanumeric one. A deployed Portal (digitalhome.cloud, amplifyapp.com)
 * prints its own host; localhost prints production's, which the backend reads.
 */
export const labelUrl = (code) => {
  const host = typeof window !== "undefined" ? window.location.host : "";
  const own = /(^|\.)(digitalhome\.cloud|amplifyapp\.com)$/i.test(host) ? host : "portal.digitalhome.cloud";
  return `HTTPS://${own.toUpperCase()}/T/${code}`;
};

/** A code's card, as the Portal opens it (the QR's /T/<code> lands there too). */
export const cardHref = (code) => `/t/?c=${encodeURIComponent(code)}`;

export const SYSTEM_NAMES = { maker5: "Maker-5", dhc: "DigitalHome.Cloud" };
