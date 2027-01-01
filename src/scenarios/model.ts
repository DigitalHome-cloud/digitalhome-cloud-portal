/** The scenarios page's pure parts (darkfactory ADR 0036): what core answers, and how it is laid out. */
export interface Row {
  id: string; label: string; series: string; round: number; letter: string; from: string | null; status: string; version: number;
  asIs: { id: string; label: string }; behind: boolean; verdict: "kept" | "dropped" | null; note: string | null;
  notes: Array<{ code: "gone" | "both"; label: string; what: string }>; labour: Labour[];
}
export interface Labour { label: string; amount: number }
type Fact = string | number | boolean | undefined | null;
export interface Change { group: string; label: string; change: "added" | "removed" | "changed"; fields?: Record<string, [Fact, Fact]> }
export interface What { cls?: string; rating?: number; sensitivity?: number; rcdType?: string; poles?: string; rows?: number; perRow?: number; function?: string }
export interface CostLine { key: string; count: number; what: What; article?: string; price?: number }
export interface Side extends Row {
  facts: { boards: number; modules: number; used: number; rcds: number; circuits: number; points: number };
  cost: { lines: CostLine[]; material: number; labour: number; total: number; missing: number };
  work: Change[];
  rules: { errors: number; warnings: number; list: Array<{ severity: string; label: string; message: string }> };
  wishes: { total: number; met: number; open: number; list: Array<{ id: string; text: string; met: boolean | null; said?: boolean }> };
}
export interface Comparison { sides: Side[]; differences: Change[] }
export interface Start {
  asIs: { id: string; label: string; version: string }; sources: Array<{ id: string; label: string }>; boards: number;
  rooms: Array<{ id: string; label: string; code?: string; within?: string }>; outside: Array<{ id: string; label: string; code?: string; within?: string }>;
  edition: string | null;
  templates: Array<{ id: string; label: string; verified: boolean; locked?: boolean; rows: number; modulesPerRow: number; rcds: number; circuits: number }>;
}

/** Series by series, the newest round on top. */
export function rounds(rows: Row[]): Array<{ key: string; series: string; round: number; rows: Row[] }> {
  const by = new Map<string, { key: string; series: string; round: number; rows: Row[] }>();
  for (const r of rows) {
    const key = `${r.series}/${r.round}`;
    const g = by.get(key) ?? { key, series: r.series, round: r.round, rows: [] };
    g.rows.push(r);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => a.series.localeCompare(b.series) || b.round - a.round);
}

/** What the page opens with: the first two of the newest round still in play. */
export function opening(rows: Row[]): string[] {
  const g = rounds(rows)[0];
  if (!g) return [];
  const alive = g.rows.filter((r) => r.verdict !== "dropped");
  return (alive.length ? alive : g.rows).slice(0, 2).map((r) => r.id);
}

/** Tick or untick one; a third takes the place of the second. Kept in the list's order, so A stays left. */
export function toggle(picked: string[], id: string, rows: Row[]): string[] {
  const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked.slice(0, 1), id];
  const at = (x: string) => rows.findIndex((r) => r.id === x);
  return next.sort((a, b) => at(a) - at(b));
}

/** Every cost line of either side, with how many each needs. */
export function costRows(sides: Side[]): Array<CostLine & { counts: number[] }> {
  const by = new Map<string, CostLine & { counts: number[] }>();
  sides.forEach((s, i) => s.cost.lines.forEach((l) => {
    const r = by.get(l.key) ?? { ...l, counts: sides.map(() => 0) };
    r.counts[i] = l.count;
    by.set(l.key, r);
  }));
  return [...by.values()];
}

/** Building work in numbers: what comes, goes and changes, group by group. */
export function tally(list: Change[]): Array<{ group: string; added: number; removed: number; changed: number }> {
  const by = new Map<string, { group: string; added: number; removed: number; changed: number }>();
  for (const c of list) {
    const g = by.get(c.group) ?? { group: c.group, added: 0, removed: 0, changed: 0 };
    g[c.change]++;
    by.set(c.group, g);
  }
  return [...by.values()];
}

/** An amount as typed: "12,50" or "1 200.5"; null for nothing, undefined for what is no amount. */
export function amount(text: string): number | null | undefined {
  const t = text.replace(/[\s\u00a0€]/g, "").replace(",", ".");
  if (!t) return null;
  return /^\d+(\.\d+)?$/.test(t) && Number(t) <= 1_000_000 ? Math.round(Number(t) * 100) / 100 : undefined;
}
export const euros = (n: number, lang: string) => new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(n);

/** "40 A · 30 mA · A": what tells two components of one kind apart. */
export const spec = (w: What) => [w.rows && `${w.rows} × ${w.perRow}`, w.rating && `${w.rating} A`, w.sensitivity && `${w.sensitivity} mA`, w.rcdType, w.poles].filter(Boolean).join(" · ");
/** Share of the modules still free, in percent. */
export const free = (f: Side["facts"]) => (f.modules ? Math.round(((f.modules - f.used) / f.modules) * 100) : 0);
