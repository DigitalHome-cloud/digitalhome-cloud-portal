// A home's spaces (darkfactory ADR 0025): the configurations function reads a
// version or option as a tree and applies edits as ops, by the ontology's
// rules (core: amplify/functions/spatial-shared). The same rules serve
// claude.ai's spatial tools.
import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
/** AWSJSON comes back encoded once more: unwrap it. */
const unwrap = (v) => { let out = v; while (typeof out === "string") out = JSON.parse(out); return out; };

const SPACES = /* GraphQL */ `
  query HomeSpaces($homeId: String!, $id: String, $rules: Boolean) { homeSpaces(homeId: $homeId, id: $id, rules: $rules) }
`;
const CHANGE = /* GraphQL */ `
  mutation ChangeHomeSpaces($homeId: String!, $option: String, $baseVersion: Int, $ops: AWSJSON!, $label: String) {
    changeHomeSpaces(homeId: $homeId, option: $option, baseVersion: $baseVersion, ops: $ops, label: $label)
  }
`;

/** { id, kind, version, tree, top, rules? } of a version or option (the live one when no id). */
export const homeSpaces = async (homeId, id = null, rules = false) =>
  unwrap((await call(SPACES, { homeId, id, rules })).homeSpaces);

/** { status: ok | conflict | invalid, option, version, tree, refs?, problems } */
export const changeHomeSpaces = async (homeId, { option = null, baseVersion = null, ops, label = null }) =>
  unwrap((await call(CHANGE, { homeId, option, baseVersion, ops: JSON.stringify(ops), label })).changeHomeSpaces);

const CADASTRE = /* GraphQL */ `
  query HomeCadastre($homeId: String!, $id: String, $query: AWSJSON) { homeCadastre(homeId: $homeId, id: $id, query: $query) }
`;
const TAKE = /* GraphQL */ `
  mutation ImportHomeCadastre($homeId: String!, $option: String, $baseVersion: Int, $pick: AWSJSON!, $label: String) {
    importHomeCadastre(homeId: $homeId, option: $option, baseVersion: $baseVersion, pick: $pick, label: $label)
  }
`;

/** The official cadastre around the home, or around { address, parcel, at: [lon, lat], radius } (ADR 0035, France). */
export const homeCadastre = async (homeId, id, query) =>
  unwrap((await call(CADASTRE, { homeId, id, query: JSON.stringify(query) })).homeCadastre);

/** The chosen parcels and outlines into an option; answers as changeHomeSpaces does. */
export const importHomeCadastre = async (homeId, { option = null, baseVersion = null, pick, label = null }) =>
  unwrap((await call(TAKE, { homeId, option, baseVersion, pick: JSON.stringify(pick), label })).importHomeCadastre);
