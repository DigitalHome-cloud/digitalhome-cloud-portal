/**
 * Drawing frames (darkfactory ADR 0030): a design of kind "frame" in the
 * labels store, A4 or A3, with title-block fields and one drawing area. The
 * two seeded ones are the D-LAB-5 frames the Designer drew in code
 * (export/dxf/library/frames.js): ISO 7200 margins (20 mm binding, 10 mm
 * else), centring marks, and the six-cell title block bottom right.
 */
import type { Design, El } from "../labels/LabelDesign";
import { fitText } from "./sheet.ts";

export const FRAME_SIZES = {
  "A4-landscape": { w: 297, h: 210 }, "A4-portrait": { w: 210, h: 297 },
  "A3-landscape": { w: 420, h: 297 }, "A3-portrait": { w: 297, h: 420 },
} as const;
export const FRAME_FIELDS = ["title", "project", "smartHomeId", "board", "date", "scale", "author", "checkedBy", "revision", "page", "format", "norm"] as const;
export type FieldKey = (typeof FRAME_FIELDS)[number];
export type Frame = Pick<Design, "w" | "h" | "r" | "els" | "name"> & { id?: string; kind?: "frame"; folderId?: string };

export const paperOf = (f: { w: number; h: number }) =>
  (Object.entries(FRAME_SIZES).find(([, s]) => s.w === f.w && s.h === f.h)?.[0] ?? "").split("-")[0] || `${f.w} × ${f.h}`;

/** The title block's captions, in the page's language. */
export interface Captions { project: string; smartHome: string; date: string; scale: string; author: string; checked: string; revision: string; page: string; format: string }
export const captionsOf = (t: (k: string) => string): Captions => ({
  project: t("dg.cap.project"), smartHome: t("dg.cap.smartHome"), date: t("dg.cap.date"), scale: t("dg.cap.scale"), author: t("dg.cap.author"),
  checked: t("dg.cap.checked"), revision: t("dg.cap.revision"), page: t("dg.cap.page"), format: t("dg.cap.format"),
});

/** A D-LAB-5 frame, A4 or A3 landscape, as a frame design. */
export function seedFrame(size: "A4" | "A3", cap: Captions): Frame {
  const { w, h } = FRAME_SIZES[`${size}-landscape`];
  const small = size === "A4";
  const W = small ? 120 : 180, H = small ? 36 : 50;
  const els: El[] = [];
  const line = (x: number, y: number, x2: number, y2: number, lw = 0.25) => els.push({ t: "line", x, y, x2, y2, w: lw });
  const text = (x: number, y: number, s: number, v: string, bold = false) => els.push({ t: "text", x, y, text: v, size: s, ...(bold ? { bold } : {}) });
  const field = (x: number, y: number, key: FieldKey, s: number, maxW: number, bold = false) => els.push({ t: "field", x, y, key, size: s, maxW, ...(bold ? { bold } : {}) });

  // the trim, the inner margin, the centring marks
  els.push({ t: "rect", x: 0, y: 0, w, h, line: 0.18 });
  els.push({ t: "rect", x: 20, y: 10, w: w - 30, h: h - 20, line: 0.5 });
  line(w / 2, 0, w / 2, 5); line(w / 2, h, w / 2, h - 5); line(0, h / 2, 5, h / 2); line(w, h / 2, w - 5, h / 2);
  text(22, 15, 3, cap.format); field(22 + cap.format.length * 1.8 + 2, 15, "format", 3, 20, true);

  // the title block, bottom right of the margin
  const x0 = w - 10 - W, y0 = h - 10 - H, rowH = H / 3, colW = W / 4, pad = 2;
  els.push({ t: "rect", x: x0, y: y0, w: W, h: H, line: 0.5 });
  line(x0, y0 + rowH, x0 + W, y0 + rowH); line(x0, y0 + 2 * rowH, x0 + W, y0 + 2 * rowH);
  line(x0 + W / 2, y0, x0 + W / 2, y0 + rowH);
  for (let i = 1; i < 4; i++) line(x0 + i * colW, y0 + rowH, x0 + i * colW, y0 + H);
  const logo = small ? 5 : 7;
  text(x0 + pad, y0 + pad + logo * 0.8, logo, "D-LAB-5", true);
  text(x0 + pad, y0 + rowH - pad, 1.8, "Digital Lab 5 — DigitalHome.Cloud");
  const titleH = small ? 3 : 4;
  field(x0 + W / 2 + pad, y0 + pad + titleH * 0.8, "title", titleH, W / 2 - 2 * pad, true);
  field(x0 + W / 2 + pad, y0 + rowH - pad, "norm", 1.8, W / 2 - 2 * pad);
  const value = small ? 2.2 : 2.8;
  const cells: Array<[number, number, string, FieldKey]> = [
    [1, 0, cap.project, "project"], [1, 1, cap.smartHome, "smartHomeId"], [1, 2, cap.date, "date"], [1, 3, cap.scale, "scale"],
    [2, 0, cap.author, "author"], [2, 1, cap.checked, "checkedBy"], [2, 2, cap.revision, "revision"], [2, 3, cap.page, "page"],
  ];
  for (const [row, col, caption, key] of cells) {
    const cx = x0 + col * colW + pad, cy = y0 + row * rowH;
    text(cx, cy + pad + 1.5, 1.6, caption);
    field(cx, cy + rowH - pad, key, value, colW - 2 * pad);
  }
  // where the drawing goes: inside the margin, above the title block
  els.push({ t: "area", x: 24, y: 18, w: w - 24 - 14, h: y0 - 18 - 4 });
  return { name: `D-LAB-5 ${size}`, kind: "frame", w, h, r: 0, els };
}

export const areaOf = (f: Frame) => {
  const a = f.els.find((e) => e.t === "area") as Extract<El, { t: "area" }> | undefined;
  return a ?? { t: "area" as const, x: 24, y: 18, w: f.w - 38, h: f.h - 40 };
};

/** How much a drawing must shrink to fit a frame's area (1 when it fits). */
export function scaleIn(f: Frame, size: { w: number; h: number }): number {
  const a = areaOf(f);
  return Math.min(1, a.w / size.w, a.h / size.h);
}

/** The smallest frame the drawing fits at 1:1, else the one it shrinks least in. */
export function pickFrame(frames: Frame[], size: { w: number; h: number }): Frame {
  const by = [...frames].sort((a, b) => a.w * a.h - b.w * b.h);
  return by.find((f) => scaleIn(f, size) >= 0.999) ?? by.reduce((best, f) => (scaleIn(f, size) > scaleIn(best, size) ? f : best));
}

export const scaleText = (k: number) => (k >= 0.999 ? "1:1" : `1:${(1 / k).toFixed(1).replace(/\.0$/, "")}`);

/** The frame with its fields filled in and the drawing area left out: plain elements to draw. */
export function filled(f: Frame, values: Partial<Record<FieldKey, string>>): El[] {
  return f.els.flatMap((e): El[] => {
    if (e.t === "area") return [];
    if (e.t !== "field") return [e];
    const v = values[e.key] ?? "";
    if (!v) return [];
    return [{ t: "text", x: e.x, y: e.y, size: e.size, text: e.maxW ? fitText(v, e.maxW, e.size) : v, ...(e.bold ? { bold: true } : {}), ...(e.align ? { align: e.align } : {}) }];
  });
}

/** Where a drawing of this size goes in the frame, and at what scale: centred in the area. */
export function placement(f: Frame, size: { w: number; h: number }) {
  const a = areaOf(f), k = scaleIn(f, size);
  return { k, x: a.x + (a.w - size.w * k) / 2, y: a.y + (a.h - size.h * k) / 2 };
}
