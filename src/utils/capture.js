// A home's walks (darkfactory ADR 0029), from the desktop: make a phone link
// (its token is shown once, as a QR code), list the walks (the inbox), read
// one with its comments, comment, withdraw a link, set a walk's status.
// claude.ai reads and comments on the same walks through its own tools.
import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
const unwrap = (v) => { let out = v; while (typeof out === "string") out = JSON.parse(out); return out; };

const READ = /* GraphQL */ `
  query HomeCapture($homeId: String!, $op: String!, $args: AWSJSON) { homeCapture(homeId: $homeId, op: $op, args: $args) }
`;
const CHANGE = /* GraphQL */ `
  mutation ChangeHomeCapture($homeId: String!, $op: String!, $args: AWSJSON) { changeHomeCapture(homeId: $homeId, op: $op, args: $args) }
`;

const read = async (homeId, op, args = {}) => unwrap((await call(READ, { homeId, op, args: JSON.stringify(args) })).homeCapture);
const change = async (homeId, op, args = {}) => unwrap((await call(CHANGE, { homeId, op, args: JSON.stringify(args) })).changeHomeCapture);

/** { walks: [{ id, label, status, entries, expiresAt, withdrawn, createdAt, createdBy, submittedAt?, takenAt?, option? }] } */
export const walks = (homeId) => read(homeId, "links");
/** { walk, id, label, entries, comments } */
export const walk = (homeId, id) => read(homeId, "draft", { id });
/** { sha256, name, thumb: { mimeType, data } | null } */
export const walkThumb = (homeId, sha256) => read(homeId, "photo", { sha256, size: "thumb" });
/** A 5-minute link to a photo or video itself. */
export const walkFile = async (homeId, sha256) => (await read(homeId, "photo", { sha256, size: "full" })).url;
/** { walk, key, url }: the key is never shown again. source: an open option, "live", or none (the newest open option, else live). stage: observe, design, build or run. */
export const createWalk = (homeId, { label, hours, source, stage } = {}) =>
  change(homeId, "createLink", { ...(label ? { label } : {}), ...(hours ? { hours } : {}), ...(source ? { source } : {}), ...(stage ? { stage } : {}) });
export const withdrawWalk = (homeId, id) => change(homeId, "withdrawLink", { id });
export const commentWalk = (homeId, id, text, entry) => change(homeId, "comment", { id, text, ...(entry ? { entry } : {}) });
export const setWalkStatus = (homeId, id, status) => change(homeId, "status", { id, status });
