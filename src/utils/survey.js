// The site survey from a phone (darkfactory ADR 0018 point 10).
//
// Blank QR tags: a code printed before anyone knows which item it will stand
// for (/id/?t=<tagId>). On site the person binds it to an item of the home,
// or to an observation of something not in the design yet; it can be bound
// again later. The tag lives in the cloud; nothing is in the code.
//
// Survey photos and notes go to the home's vault through the same API as the
// edge's uploads, filed under the configuration the card was read from and
// tagged with what they show: survey, item:<id>, kind:<kind>, room:<name>.

import { generateClient } from "aws-amplify/api";

const client = generateClient();
const call = async (query, variables = {}) => (await client.graphql({ query, variables, authMode: "userPool" })).data;
const parse = (x) => (typeof x === "string" ? JSON.parse(x) : x);

export const TAG_ID = /^t-[abcdefghjkmnpqrstuvwxyz23456789]{10}$/;

// ── tags ─────────────────────────────────────────────────────────────────────

const HOME_TAG = /* GraphQL */ `
  query HomeTag($tagId: String!) { homeTag(tagId: $tagId) { tagId homeId item boundAt } }
`;
const BIND_TAG = /* GraphQL */ `
  mutation BindHomeTag($tagId: String!, $item: String) { bindHomeTag(tagId: $tagId, item: $item) { tagId homeId item boundAt } }
`;
const MINT_TAGS = /* GraphQL */ `
  mutation MintHomeTags($homeId: String!, $count: Int!) { mintHomeTags(homeId: $homeId, count: $count) { homeId tags } }
`;
/** Mint one new tag for the home and bind it to an item at once: its id. */
export async function newTagFor(homeId, item) {
  const tagId = (await call(MINT_TAGS, { homeId, count: 1 })).mintHomeTags.tags[0];
  await bindTag(tagId, item);
  return tagId;
}
/** Mint `count` blank tags for the home (1 to 200): their ids. */
export const mintTags = async (homeId, count) => (await call(MINT_TAGS, { homeId, count })).mintHomeTags.tags;
export const tagUrl = (tagId) => `${window.location.origin}/id/?t=${tagId}`;
export const itemUrl = (homeId, item) => `${window.location.origin}/id/?h=${homeId}&i=${item}`;
export const homeTag = async (tagId) => (await call(HOME_TAG, { tagId })).homeTag;
export const bindTag = async (tagId, item) => (await call(BIND_TAG, { tagId, item: item || null })).bindHomeTag;

/** An observation: something seen on site that the design does not have yet. */
export const observationId = (tagId) => `obs-${String(tagId).replace(/^t-/, "")}`;
export const isObservation = (item) => /^obs-/.test(item || "");

// ── the vault ────────────────────────────────────────────────────────────────

const ITEMS = /* GraphQL */ `
  query HomeVaultItems($homeId: String!, $tag: String) {
    homeVaultItems(homeId: $homeId, tag: $tag) {
      items { sha256 kind name caption tags thumbUrl uploadedAt }
    }
  }
`;
const REQUEST = /* GraphQL */ `
  mutation RequestHomeVaultUpload($homeId: String!, $files: AWSJSON!) {
    requestHomeVaultUpload(homeId: $homeId, files: $files)
  }
`;
const COMMIT = /* GraphQL */ `
  mutation CommitHomeVaultItem($homeId: String!, $file: AWSJSON!) {
    commitHomeVaultItem(homeId: $homeId, file: $file) { status sha256 }
  }
`;
const TAG = /* GraphQL */ `
  mutation TagHomeVaultItems($homeId: String!, $sha256s: [String]!, $add: [String], $remove: [String]) {
    tagHomeVaultItems(homeId: $homeId, sha256s: $sha256s, add: $add, remove: $remove)
  }
`;

/** The vault items carrying a tag (item:<id>), newest first. */
export async function itemsTagged(homeId, tag) {
  const items = (await call(ITEMS, { homeId, tag })).homeVaultItems?.items || [];
  return items.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
}

/** The subject tags of an observation: never an address, ids and short words. */
export function subjectTags({ item, kind, room }) {
  const tags = ["survey"];
  if (item) tags.push(`item:${item}`);
  if (kind && /^[a-z_]{2,20}$/.test(kind)) tags.push(`kind:${kind}`);
  const r = String(room || "").replace(/[^\p{L}\p{N} ._'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (r) tags.push(`room:${r}`);
  return tags;
}

export async function sha256Hex(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A canvas as a small picture: WebP, or JPEG where the browser writes no WebP (Safari). */
const picture = async (canvas, quality) => {
  for (const type of ["image/webp", "image/jpeg"]) {
    const blob = await new Promise((res) => canvas.toBlob(res, type, quality));
    if (blob && blob.type === type) return blob;
  }
  return null;
};

/**
 * Six stills of a video, from its start to its end, in one picture: its
 * thumbnail, and what claude.ai sees of it. Null if the browser cannot.
 */
export async function stills(file, { columns = 3, rows = 2, side = 480 } = {}) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  const on = (event, start) =>
    new Promise((res, rej) => {
      const late = setTimeout(() => rej(new Error(event)), 8000);
      video.addEventListener(event, () => { clearTimeout(late); res(); }, { once: true });
      video.addEventListener("error", () => { clearTimeout(late); rej(new Error("video")); }, { once: true });
      start();
    });
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    await on("loadeddata", () => { video.src = url; video.load(); });
    // a film from the browser itself may not say how long it is until it is read to its end
    if (!Number.isFinite(video.duration)) await on("seeked", () => { video.currentTime = 1e6; });
    const scale = Math.min(1, side / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w * columns;
    canvas.height = h * rows;
    const n = columns * rows;
    const length = Number.isFinite(video.duration) ? video.duration : video.currentTime;
    for (let i = 0; i < n; i++) {
      await on("seeked", () => { video.currentTime = (length * (i + 0.5)) / n; });
      canvas.getContext("2d").drawImage(video, (i % columns) * w, Math.floor(i / columns) * h, w, h);
    }
    return await picture(canvas, 0.75);
  } catch (e) {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** A 320 px thumbnail of a photo, or null if the browser cannot make one. */
export async function thumbnail(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await picture(canvas, 0.8);
  } catch (e) {
    return null;
  }
}

const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);

/**
 * Put one photo (or, without one, the note as a small Markdown file) into the
 * vault, filed under configVersion and tagged with what it shows.
 * Returns the item's sha256.
 */
export async function uploadObservation(homeId, { file, note, configVersion, tags }) {
  const caption = String(note || "").trim().slice(0, 500);
  let blob = file;
  let name = file ? `survey-${stamp()}.${(file.name.split(".").pop() || "jpg").toLowerCase()}` : `survey-note-${stamp()}.md`;
  if (!blob) {
    if (!caption) throw new Error("a photo or a note");
    blob = new Blob([`${caption}\n`], { type: "text/markdown" });
  }
  const contentType = blob.type || (file ? "image/jpeg" : "text/markdown");
  const thumb = file ? await thumbnail(file) : null;
  const offer = {
    sha256: await sha256Hex(blob), size: blob.size, name, contentType,
    takenAt: new Date().toISOString(), caption: caption || undefined, configVersion: configVersion || undefined, thumb: !!thumb, thumbType: thumb?.type,
  };
  const answer = parse((await call(REQUEST, { homeId, files: JSON.stringify([offer]) })).requestHomeVaultUpload);
  const got = answer.files?.[0];
  if (!got) throw new Error("the vault did not answer");
  if (got.status === "too_large") throw new Error("this file is too large for the vault");
  if (got.status === "new") {
    const put = await fetch(got.url, { method: "PUT", headers: got.headers, body: blob });
    if (!put.ok) throw new Error(`the upload failed (${put.status})`);
    if (got.thumbUrl && thumb) await fetch(got.thumbUrl, { method: "PUT", headers: got.thumbHeaders, body: thumb }).catch(() => null);
    await call(COMMIT, { homeId, file: JSON.stringify(offer) });
  }
  if (tags && tags.length) await call(TAG, { homeId, sha256s: [offer.sha256], add: tags, remove: [] });
  return offer.sha256;
}
