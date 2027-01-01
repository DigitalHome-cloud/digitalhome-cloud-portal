// A home's to-be scenarios (darkfactory ADR 0036): planning options made from a
// template on the as-is, compared and copied into the next round. The
// configurations function does the work (core: configurations-shared/scenarios);
// claude.ai has the same calls, except which one is kept.
import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
const unwrap = (v) => { let out = v; while (typeof out === "string") out = JSON.parse(out); return out; };

const READ = /* GraphQL */ `
  query HomeScenarios($homeId: String!, $op: String!, $args: AWSJSON) { homeScenarios(homeId: $homeId, op: $op, args: $args) }
`;
const CHANGE = /* GraphQL */ `
  mutation ChangeHomeScenarios($homeId: String!, $op: String!, $args: AWSJSON) { changeHomeScenarios(homeId: $homeId, op: $op, args: $args) }
`;
export const readScenarios = async (homeId, op, args = {}) => unwrap((await call(READ, { homeId, op, args: JSON.stringify(args) })).homeScenarios);
export const changeScenarios = async (homeId, op, args = {}) => unwrap((await call(CHANGE, { homeId, op, args: JSON.stringify(args) })).changeHomeScenarios);
