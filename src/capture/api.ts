/**
 * The phone's side of a walk (darkfactory ADR 0029): every call goes to the
 * capture endpoint with the link's token, and reaches only that link's home.
 * No sign-in; nothing here can change a configuration.
 */
import outputs from "../amplify_outputs.json";
// @ts-ignore — plain JS helpers shared with the ID card's survey photos
import { sha256Hex, thumbnail } from "../utils/survey";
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

/** One photo into the home's vault: its fingerprint, then the file and its thumbnail, then kept. Returns the SHA-256. */
export async function uploadPhoto(key: string, file: File): Promise<string> {
  const thumb: Blob | null = await thumbnail(file);
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const offer = {
    sha256: (await sha256Hex(file)) as string, size: file.size, contentType: file.type || "image/jpeg",
    name: `walk-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}.${/^(jpe?g|png|webp)$/.test(ext) ? ext : "jpg"}`,
    takenAt: new Date(file.lastModified || Date.now()).toISOString(), thumb: !!thumb,
  };
  const got = await post<Upload>(key, "photo", { file: offer });
  if (got.status === "too_large") throw new CaptureError(413, "too-large");
  if (got.status === "new") {
    const put = await fetch(got.url!, { method: "PUT", headers: got.headers, body: file });
    if (!put.ok) throw new CaptureError(put.status, "upload");
    if (thumb && got.thumbUrl) await fetch(got.thumbUrl, { method: "PUT", headers: got.thumbHeaders, body: thumb }).catch(() => null);
    await post(key, "photoDone", { file: offer });
  }
  return offer.sha256;
}
