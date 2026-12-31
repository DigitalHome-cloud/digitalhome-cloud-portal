// A home's network (darkfactory ADR 0032): the configurations function reads the
// LAN of a version or option with its findings, the reservations for the
// router and the edge's latest scan beside it, and applies edits as ops into a
// planning option (core: amplify/functions/network-shared). The same rules
// serve claude.ai's network tools.
import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
/** AWSJSON comes back encoded once more: unwrap it. */
const unwrap = (v) => { let out = v; while (typeof out === "string") out = JSON.parse(out); return out; };

const NETWORK = /* GraphQL */ `
  query HomeNetwork($homeId: String!, $id: String, $types: Boolean, $scan: Boolean, $reservationLimit: Int) {
    homeNetwork(homeId: $homeId, id: $id, types: $types, scan: $scan, reservationLimit: $reservationLimit)
  }
`;
const CHANGE = /* GraphQL */ `
  mutation ChangeHomeNetwork($homeId: String!, $option: String, $baseVersion: Int, $ops: AWSJSON!, $label: String, $reservationLimit: Int) {
    changeHomeNetwork(homeId: $homeId, option: $option, baseVersion: $baseVersion, ops: $ops, label: $label, reservationLimit: $reservationLimit)
  }
`;

/** { id, kind, version, network, findings, reservations, suggestion, scan, types? } (the live one when no id). */
export const homeNetwork = async (homeId, id = null, { types = false, reservationLimit = null } = {}) =>
  unwrap((await call(NETWORK, { homeId, id, types, scan: true, reservationLimit })).homeNetwork);

/** { status: ok | conflict | invalid, option, version, network, findings, reservations, suggestion, refs?, problems } */
export const changeHomeNetwork = async (homeId, { option = null, baseVersion = null, ops, label = null, reservationLimit = null }) =>
  unwrap((await call(CHANGE, { homeId, option, baseVersion, ops: JSON.stringify(ops), label, reservationLimit })).changeHomeNetwork);
