/**
 * An SVG path flattened into polylines, for the DXF (which gets lines only)
 * and for a symbol's extent. Handles M L H V A C S Q Z, absolute and
 * relative; curves and arcs become short straight pieces.
 */
export type Pt = [number, number];

const TOKENS = /([MmLlHhVvAaCcSsQqZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/g;
const STEPS = 12;

export function flattenPath(d: string): Pt[][] {
  const toks: Array<string | number> = [];
  for (const m of d.matchAll(TOKENS)) toks.push(m[1] ?? Number(m[2]));
  const out: Pt[][] = [];
  let line: Pt[] = [];
  let cur: Pt = [0, 0], start: Pt = [0, 0], ctrl: Pt | null = null;
  let cmd = "", i = 0;
  const n = () => toks[i++] as number;
  const flush = () => { if (line.length > 1) out.push(line); line = []; };
  const to = (p: Pt) => { if (!line.length) line.push(cur); line.push(p); cur = p; };

  while (i < toks.length) {
    if (typeof toks[i] === "string") cmd = toks[i++] as string;
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase();
    const at = (x: number, y: number): Pt => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
    switch (cmd.toUpperCase()) {
      case "M": flush(); cur = at(n(), n()); start = cur; line = [cur]; cmd = rel ? "l" : "L"; ctrl = null; break;
      case "L": to(at(n(), n())); ctrl = null; break;
      case "H": { const x = n(); to([rel ? cur[0] + x : x, cur[1]]); ctrl = null; break; }
      case "V": { const y = n(); to([cur[0], rel ? cur[1] + y : y]); ctrl = null; break; }
      case "Z": to(start); flush(); line = [start]; ctrl = null; break;
      case "C": {
        const c1 = at(n(), n()), c2 = at(n(), n()), p = at(n(), n());
        cubic(cur, c1, c2, p).forEach(to); ctrl = c2; break;
      }
      case "S": {
        const c1: Pt = ctrl ? [2 * cur[0] - ctrl[0], 2 * cur[1] - ctrl[1]] : cur;
        const c2 = at(n(), n()), p = at(n(), n());
        cubic(cur, c1, c2, p).forEach(to); ctrl = c2; break;
      }
      case "Q": {
        const c = at(n(), n()), p = at(n(), n()), p0 = cur;
        for (let k = 1; k <= STEPS; k++) { const t = k / STEPS, u = 1 - t; to([u * u * p0[0] + 2 * u * t * c[0] + t * t * p[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p[1]]); }
        ctrl = null; break;
      }
      case "A": {
        const rx = n(), ry = n(), rot = n(), large = n(), sweep = n(), p = at(n(), n());
        arc(cur, rx, ry, rot, !!large, !!sweep, p).forEach(to); ctrl = null; break;
      }
      default: i++;
    }
  }
  flush();
  return out;
}

function cubic(p0: Pt, c1: Pt, c2: Pt, p: Pt): Pt[] {
  const pts: Pt[] = [];
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS, u = 1 - t;
    pts.push([u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p[0],
      u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p[1]]);
  }
  return pts;
}

/** An SVG arc (endpoint form) as points, per the SVG spec's centre conversion. */
function arc(p0: Pt, rx: number, ry: number, rotDeg: number, large: boolean, sweep: boolean, p: Pt): Pt[] {
  if (!rx || !ry || (p0[0] === p[0] && p0[1] === p[1])) return [p];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const phi = (rotDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (p0[0] - p[0]) / 2, dy = (p0[1] - p[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p[0]) / 2, cy = sin * cx1 + cos * cy1 + (p0[1] + p[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const steps = Math.max(4, Math.ceil((Math.abs(dt) / (Math.PI / 2)) * STEPS / 2));
  const pts: Pt[] = [];
  for (let k = 1; k <= steps; k++) {
    const t = t1 + (dt * k) / steps;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    pts.push([cos * x - sin * y + cx, sin * x + cos * y + cy]);
  }
  pts[pts.length - 1] = p;
  return pts;
}
