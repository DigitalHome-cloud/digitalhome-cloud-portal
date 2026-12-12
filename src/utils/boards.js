// A home's distribution boards (darkfactory ADR 0027): the configurations
// function reads a version or option's boards with their findings, applies
// edits as ops into a planning option, and makes a bill of materials from the
// sellers' catalogues (core: amplify/functions/board-shared). The same rules
// serve claude.ai's board tools.
import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
/** AWSJSON comes back encoded once more: unwrap it. */
const unwrap = (v) => { let out = v; while (typeof out === "string") out = JSON.parse(out); return out; };

const BOARDS = /* GraphQL */ `
  query HomeBoards($homeId: String!, $id: String, $types: Boolean, $lang: String) { homeBoards(homeId: $homeId, id: $id, types: $types, lang: $lang) }
`;
const CHANGE = /* GraphQL */ `
  mutation ChangeHomeBoards($homeId: String!, $option: String, $baseVersion: Int, $ops: AWSJSON!, $label: String, $lang: String) {
    changeHomeBoards(homeId: $homeId, option: $option, baseVersion: $baseVersion, ops: $ops, label: $label, lang: $lang)
  }
`;
const BOM = /* GraphQL */ `
  query HomeBoardBom($homeId: String!, $id: String, $sellers: [String]) { homeBoardBom(homeId: $homeId, id: $id, sellers: $sellers) }
`;
const CATALOGUE = /* GraphQL */ `
  query BoardCatalogue($homeId: String!, $query: AWSJSON!) { boardCatalogue(homeId: $homeId, query: $query) }
`;

/** { id, kind, version, country, edition, boards, circuits, rcds, findings, types? } (the live one when no id). */
export const homeBoards = async (homeId, id = null, { types = false, lang = "en" } = {}) =>
  unwrap((await call(BOARDS, { homeId, id, types, lang })).homeBoards);

/** { status: ok | conflict | invalid, option, version, boards, circuits, rcds, findings, refs?, problems } */
export const changeHomeBoards = async (homeId, { option = null, baseVersion = null, ops, label = null, lang = "en" }) =>
  unwrap((await call(CHANGE, { homeId, option, baseVersion, ops: JSON.stringify(ops), label, lang })).changeHomeBoards);

/** { id, country, lines: [{ board, item, label, need, article?, problem?, alternatives? }], unmatched } */
export const homeBoardBom = async (homeId, id = null, sellers = null) =>
  unwrap((await call(BOM, { homeId, id, sellers })).homeBoardBom);

/** { country, cls, articles: [{ seller, reference, label, … }] } */
export const boardCatalogue = async (homeId, query) =>
  unwrap((await call(CATALOGUE, { homeId, query: JSON.stringify(query) })).boardCatalogue);
