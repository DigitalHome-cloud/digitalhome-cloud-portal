/**
 * The phone's side of a walk (darkfactory ADR 0029): every call goes to the
 * capture endpoint with the link's token, and reaches only that link's home.
 * No sign-in; nothing here can change a configuration.
 */
import outputs from "../amplify_outputs.json";
// @ts-ignore — plain JS helpers shared with the ID card's survey photos
import { sha256Hex, stills, thumbnail } from "../utils/survey";
import type { Entry, Hello, Walk } from "./model";

export const CAPTURE_URL: string = ((outputs as { custom?: { capture_url?: string } }).custom?.capture_url ?? "").replace(/\/?$/, "/");

export class CaptureError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function post<T>(key: string, op: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!CAPTURE_URL || CAPTURE_URL === "/") throw new CaptureError(0, "no-endpoint");
  let r: Response;
  try {
    r = await fetch(CAPTURE_URL, {
      method: "POST", headers: { "content-type": "application/json", "x-capture-key": key },
      body: JSON.stringify({ op, ...args }), referrerPolicy: "no-referrer", credentials: "omit",
    });
  } catch {
    throw new CaptureError(0, "offline");
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new CaptureError(r.status, String((body as { error?: string }).error ?? r.status));
  return body as T;
}

export const hello = (key: string) => post<Hello>(key, "hello");
export const saveEntry = (key: string, entry: unknown) => post<{ entry: Entry; entries: number }>(key, "saveEntry", { entry });
export const removeEntry = (key: string, id: string) => post<{ entries: number }>(key, "removeEntry", { id });
export const submit = (key: string) => post<{ link: Walk }>(key, "submit");

interface Upload { status: "new" | "known" | "too_large"; url?: string; headers?: Record<string, string>; thumbUrl?: string; thumbHeaders?: Record<string, string> }

export const MAX_VIDEO = 200 * 1024 * 1024;
const videoExt = (file: File) => (/webm/.test(file.type) ? "webm" : /quicktime/.test(file.type) || /\.mov$/i.test(file.name) ? "mov" : "mp4");
export const isVideo = (file: File) => file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name);

/** The file to its place in the vault; `seen` hears how much is through, 0 to 1. */
const putFile = (url: string, headers: Record<string, string>, body: Blob, seen?: (part: number) => void) =>
  new Promise<void>((done, fail) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable) seen?.(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? done() : fail(new CaptureError(x.status, "upload")));
    x.onerror = () => fail(new CaptureError(0, "offline"));
    x.send(body);
  });

/**
 * One photo or short video into the home's vault: its fingerprint, then its
 * thumbnail (of a video: stills of it) and the file, then kept. Returns the
 * SHA-256, and the small picture of it, if the phone could make one.
 */
export async function upload(key: string, file: File, seen?: (part: number) => void): Promise<{ sha: string; video: boolean; small: Blob | null }> {
  const video = isVideo(file);
  if (video && file.size > MAX_VIDEO) throw new CaptureError(413, "video-too-large");
  const thumb: Blob | null = await (video ? stills(file) : thumbnail(file));
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const offer = {
    sha256: (await sha256Hex(file)) as string, size: file.size, contentType: file.type.split(";")[0] || (video ? "video/mp4" : "image/jpeg"),
    name: `walk-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}.${video ? videoExt(file) : /^(jpe?g|png|webp)$/.test(ext) ? ext : "jpg"}`,
    takenAt: new Date(file.lastModified || Date.now()).toISOString(), thumb: !!thumb, ...(thumb ? { thumbType: thumb.type } : {}),
  };
  const got = await post<Upload>(key, "photo", { file: offer });
  if (got.status === "too_large") throw new CaptureError(413, "too-large");
  if (got.status === "new") {
    // the small one first: both addresses are good for minutes only, and a video takes some
    if (thumb && got.thumbUrl) await putFile(got.thumbUrl, got.thumbHeaders ?? {}, thumb).catch(() => null);
    await putFile(got.url!, got.headers ?? {}, file, seen);
    await post(key, "photoDone", { file: offer });
  }
  return { sha: offer.sha256, video, small: thumb };
}
