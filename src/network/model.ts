/**
 * The network designer's pure parts (darkfactory ADR 0032): the topology tree,
 * a cabinet's units or shelves, where a device may be mounted, the ops a row's
 * edit becomes, planning the edge server, and the reservation list's lines.
 * The cloud's rules (core network-shared) stay the judge; this only keeps the
 * obvious mistakes from being sent.
 */

export const ADDRESSING = ["reserved", "device", "dynamic"] as const;
export type Addressing = (typeof ADDRESSING)[number];
export const MEDIA = ["ethernet", "wifi-2.4", "wifi-5", "wifi-6", "powerline"] as const;
export type Medium = (typeof MEDIA)[number];

export interface Ref { iri: string; label: string }
export interface NetDevice {
  iri: string; id: string; label: string; types: string[]; functions: string[]; room?: Ref;
  role: "infrastructure" | "device"; inLan: boolean;
  ip?: string; mac?: string; hostname?: string; addressing?: Addressing;
  uplink?: Ref & { medium?: Medium };
  mount?: { cabinet: string; position: number; height: number };
  toVerify?: boolean;
}
export interface Cabinet {
  iri: string; id: string; label: string; form: "rack" | "shelf"; size: number; room?: Ref;
  devices: Array<{ iri: string; label: string; position: number; height: number }>;
}
export interface Network {
  iri?: string; label?: string; subnet?: string; dhcpStart?: string; dhcpEnd?: string;
  gateway?: Ref & { ip?: string };
  devices: NetDevice[]; cabinets: Cabinet[];
}
export interface Finding { level: "error" | "warning" | "info"; code: string; message: string; devices?: string[] }
export interface ScanDevice { ip: string; mac?: string; vendor?: string; hostname?: string; ports?: number[]; role?: string }
export type Status = "ok" | "notSeen" | "otherIp" | "newMac";
export interface ScanView { at: string; devices: Array<{ iri: string; status: Status; seen?: ScanDevice }>; unknown: ScanDevice[] }
export interface Reservation { label: string; hostname?: string; mac?: string; ip?: string }
export type Op = { op: string; [k: string]: unknown };
export interface Loaded {
  id: string; kind: string; version: string | number;
  network: Network; findings: Finding[]; reservations: Reservation[];
  suggestion: { ops: Op[]; left: string[] }; scan: ScanView | null;
}

// ---------------------------------------------------------------- addresses --

export function ipNumber(s: unknown): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
export const ipText = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export function subnetOf(s: unknown): { base: number; bits: number; size: number } | null {
  const m = /^([\d.]+)\/(\d{1,2})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const ip = ipNumber(m[1]), bits = Number(m[2]);
  if (ip === null || bits < 16 || bits > 30) return null;
  const size = 2 ** (32 - bits);
  return { base: ip - (ip % size), bits, size };
}
export function macText(s: unknown): string | null {
  const raw = String(s ?? "").trim();
  const hex = raw.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (hex.length !== 12 || !/^[0-9a-f:\-. ]+$/i.test(raw)) return null;
  return hex.match(/../g)!.join(":");
}

/** The first free host number in [from, to] of the subnet, outside the DHCP range; null when none. */
export function freeHost(net: Network, [from, to]: [number, number]): string | null {
  const sub = subnetOf(net.subnet);
  if (!sub) return null;
  const a = ipNumber(net.dhcpStart), b = ipNumber(net.dhcpEnd);
  const used = new Set(net.devices.map((d) => ipNumber(d.ip)).filter((x): x is number => x !== null));
  for (let h = from; h <= to; h++) {
    const ip = sub.base + h;
    if (ip <= sub.base || ip >= sub.base + sub.size - 1) continue;
    if (a !== null && b !== null && ip >= a && ip <= b) continue;
    if (!used.has(ip)) return ipText(ip);
  }
  return null;
}

// ----------------------------------------------------------------- topology --

export interface Node { device: NetDevice; medium?: Medium; children: Node[] }

/**
 * Who hangs on whom: the roots are the devices with no uplink that something
 * hangs on (the router first); devices linked to nothing come apart.
 */
export function topology(net: Network): { roots: Node[]; apart: NetDevice[] } {
  const byIri = new Map(net.devices.map((d) => [d.iri, d]));
  const kids = new Map<string, NetDevice[]>();
  for (const d of net.devices) if (d.uplink && byIri.has(d.uplink.iri)) {
    if (!kids.has(d.uplink.iri)) kids.set(d.uplink.iri, []);
    kids.get(d.uplink.iri)!.push(d);
  }
  const seen = new Set<string>();
  const node = (d: NetDevice): Node => {
    seen.add(d.iri);
    return { device: d, medium: d.uplink?.medium, children: (kids.get(d.iri) ?? []).filter((c) => !seen.has(c.iri)).map(node) };
  };
  const tops = net.devices.filter((d) => (!d.uplink || !byIri.has(d.uplink.iri)) && kids.has(d.iri))
    .sort((a, b) => (a.iri === net.gateway?.iri ? -1 : b.iri === net.gateway?.iri ? 1 : 0));
  const roots = tops.map(node);
  return { roots, apart: net.devices.filter((d) => !seen.has(d.iri)) };
}

// ----------------------------------------------------------------- cabinets --

export interface Slot { position: number; device?: { iri: string; label: string; height: number }; covered?: string; devices?: Cabinet["devices"] }

/** A rack's units top to bottom (unit 1 at the bottom, a device drawn at its lowest unit); a shelf's shelves top to bottom (1 at the top). */
export function slots(c: Cabinet): Slot[] {
  if (c.form === "shelf") return Array.from({ length: c.size }, (_, i) => ({ position: i + 1, devices: c.devices.filter((d) => d.position === i + 1) }));
  const out: Slot[] = [];
  for (let u = c.size; u >= 1; u--) {
    const at = c.devices.find((d) => d.position === u);
    const over = c.devices.find((d) => d.position < u && d.position + d.height - 1 >= u);
    out.push({ position: u, ...(at ? { device: at } : {}), ...(over ? { covered: over.iri } : {}) });
  }
  return out;
}

/** May a device of this height go at this position? "" when it may, else why (a key of nw.why.*). */
export function mayMount(c: Cabinet, position: number, height = 1, device?: string): string {
  if (!Number.isInteger(position) || position < 1 || position > c.size) return "outside";
  if (c.form === "shelf") return "";
  if (position + height - 1 > c.size) return "fit";
  const clash = c.devices.some((d) => d.iri !== device && d.position <= position + height - 1 && position <= d.position + d.height - 1);
  return clash ? "taken" : "";
}

/** The lowest unit a device of this height fits (a rack), or the first shelf; null when the rack is full. */
export function freePosition(c: Cabinet, height = 1): number | null {
  if (c.form === "shelf") return c.size >= 1 ? 1 : null;
  for (let u = 1; u <= c.size; u++) if (!mayMount(c, u, height)) return u;
  return null;
}

// ---------------------------------------------------------------- the edits --

export interface RowEdit { ip: string; mac: string; hostname: string; addressing: Addressing | ""; uplink: string; medium: Medium | "" }
export const rowOf = (d: NetDevice): RowEdit => ({
  ip: d.ip ?? "", mac: d.mac ?? "", hostname: d.hostname ?? "", addressing: d.addressing ?? "",
  uplink: d.uplink?.iri ?? "", medium: d.uplink?.medium ?? "",
});

/** What is wrong with a row before it is sent: keys of nw.why.*. */
export function rowProblems(e: RowEdit, net: Network, self: string): string[] {
  const out: string[] = [];
  if (e.ip.trim() && ipNumber(e.ip) === null) out.push("ip");
  if (e.mac.trim() && !macText(e.mac)) out.push("mac");
  if (e.hostname.trim() && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(e.hostname.trim())) out.push("hostname");
  if (e.uplink && e.uplink === self) out.push("self");
  if (e.uplink && wouldLoop(net, self, e.uplink)) out.push("loop");
  return out;
}

/** Would hanging self on uplink make a loop (uplink already hangs, through others, on self)? */
export function wouldLoop(net: Network, self: string, uplink: string): boolean {
  const byIri = new Map(net.devices.map((d) => [d.iri, d]));
  let at: string | undefined = uplink;
  for (let i = 0; at && i <= net.devices.length; i++) {
    if (at === self) return true;
    at = byIri.get(at)?.uplink?.iri;
  }
  return false;
}

/** The ops a row's edit becomes: setAddress for what changed (null clears), connect or disconnect. */
export function rowOps(d: NetDevice, e: RowEdit): Op[] {
  const was = rowOf(d);
  const ops: Op[] = [];
  const set: Op = { op: "setAddress", device: d.iri };
  const field = (k: "ip" | "mac" | "hostname" | "addressing", v: string) => {
    const now = k === "mac" ? macText(v) ?? v.trim() : v.trim();
    if (now !== was[k]) set[k] = now || null;
  };
  field("ip", e.ip); field("mac", e.mac); field("hostname", e.hostname); field("addressing", e.addressing);
  if (Object.keys(set).length > 2) ops.push(set);
  if (e.uplink !== was.uplink || (e.uplink && e.medium !== was.medium)) {
    ops.push(e.uplink ? { op: "connect", device: d.iri, to: e.uplink, medium: e.medium || null } : { op: "disconnect", device: d.iri });
  }
  return ops;
}

/** Is there a server (the edge, planned or real) on the network yet? */
export const hasServer = (net: Network) => net.devices.some((d) => d.types.some((t) => /Server$/.test(t)));

/**
 * "Plan the edge server": a generic planned device (no article until the
 * hardware is chosen), a reserved address in .2–.9, and a place in the
 * cabinet when one is given and has room. Its room is the cabinet's.
 */
export function edgePlan(net: Network, o: { label: string; cabinet?: Cabinet; room?: string }): Op[] {
  const room = o.cabinet?.room?.iri ?? o.room;
  const ops: Op[] = [{
    op: "addRoomDevice", ref: "edge", label: o.label, functions: ["network/controlled/gateway"], cls: "brick:Server", toVerify: true,
    ...(room ? { room } : {}),
  }];
  const ip = freeHost(net, [2, 9]);
  ops.push({ op: "setAddress", device: "$edge", addressing: "reserved", ...(ip ? { ip } : {}), hostname: "dhc-edge" });
  if (net.gateway) ops.push({ op: "connect", device: "$edge", to: net.gateway.iri, medium: "ethernet" });
  const pos = o.cabinet ? freePosition(o.cabinet, 1) : null;
  if (o.cabinet && pos !== null) ops.push({ op: "mount", device: "$edge", cabinet: o.cabinet.iri, position: pos, height: 1 });
  return ops;
}

/** A device the scan found, taken into the configuration (only when the person says so: personal devices stay out). */
export function fromScanOps(s: ScanDevice, o: { label: string; functions: string[]; room?: string; addressing?: Addressing }): Op[] {
  return [
    { op: "addRoomDevice", ref: "seen", label: o.label.trim().slice(0, 80), functions: o.functions, ...(o.room ? { room: o.room } : {}) },
    {
      op: "setAddress", device: "$seen", ip: s.ip, ...(s.mac ? { mac: s.mac } : {}),
      ...(s.hostname && /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(s.hostname) ? { hostname: s.hostname } : {}),
      addressing: o.addressing ?? "dynamic",
    },
  ];
}

/**
 * The edge found itself in its scan (role "edge") and a server is planned
 * without a MAC: the scan fills the slot — its MAC, and its hostname when
 * the plan has none. The planned (reserved) address stays: the router
 * gives it once the reservation is entered.
 */
export function edgeFill(net: Network, s: ScanDevice): Op[] | null {
  if (s.role !== "edge" || !s.mac) return null;
  const server = net.devices.find((d) => d.types.some((t) => /Server$/.test(t)) && !d.mac);
  if (!server || net.devices.some((d) => d.mac === s.mac)) return null;
  return [{ op: "setAddress", device: server.iri, mac: s.mac, ...(s.hostname && !server.hostname && /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(s.hostname) ? { hostname: s.hostname } : {}) }];
}

/** A scanned device's key, for "ignore (personal)": its MAC, else its address. */
export const scanKey = (s: ScanDevice) => s.mac || s.ip;

/** One line of the reservation list as the router asks for it: description, MAC, address. */
export const reservationLine = (r: Reservation) => [r.hostname || r.label, r.mac ?? "", r.ip ?? ""].join("\t");

/** The scan's status of a configured device; undefined when there is no scan. */
export const statusOf = (scan: ScanView | null, iri: string) => scan?.devices.find((d) => d.iri === iri);

/** The findings about one device. */
export const findingsOf = (all: Finding[], iri: string) => all.filter((f) => f.devices?.includes(iri));
