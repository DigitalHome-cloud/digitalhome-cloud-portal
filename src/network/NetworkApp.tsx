/**
 * The network designer (/network, darkfactory ADR 0032): the home's LAN as the
 * configuration holds it — subnet and DHCP range, each device's address and
 * how it gets it, who hangs on whom, the cabinet (a shelf or a rack) the
 * network devices sit in — beside what the edge's latest scan saw. Every edit
 * is a network op into a planning option, as on /boards and /circuits. The
 * router has no API: the reservation list is printed and entered by hand, and
 * the next scan checks it.
 */
import * as React from "react";
import { Link } from "gatsby";
// @ts-ignore — plain JS helpers
import { configurations } from "../utils/homeConfig";
// @ts-ignore
import { changeHomeNetwork, homeNetwork } from "../utils/network";
// @ts-ignore
import { homeBoards } from "../utils/boards";
// @ts-ignore
import { homeSpaces } from "../utils/spaces";
import { useT } from "../labels/i18n";
import { flatten, type Tree } from "../spaces/model";
import { Sym } from "../capture/Sym";
import { fnLabel, symbolOf, type Fn } from "../capture/model";
import {
  ADDRESSING, MEDIA, edgeFill, edgePlan, findingsOf, fromScanOps, hasServer, mayMount, freePosition, reservationLine, rowOf, rowOps, rowProblems,
  scanKey, slots, statusOf, topology,
  type Cabinet, type Loaded, type NetDevice, type Node, type Op, type RowEdit, type ScanDevice,
} from "./model";

interface Here { homeId: string }
interface Source { id: string; name: string; option: boolean }
interface Room { id: string; label: string; floor: string }
interface ConfigDevice { iri: string; label: string; functions: string[]; room?: { iri: string; label: string } }

const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);
const store = (k: string) => { try { return JSON.parse(window.localStorage.getItem(k) || "null"); } catch { return null; } };
const keep = (k: string, v: unknown) => { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const NetworkApp: React.FC<{ home: Here | null; smartHomeId: string }> = ({ home, smartHomeId }) => {
  const { t, lang } = useT();
  const homeId = home?.homeId ?? "";
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [data, setData] = React.useState<Loaded | null>(null);
  const [fns, setFns] = React.useState<Fn[]>([]);
  const [all, setAll] = React.useState<ConfigDevice[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [problems, setProblems] = React.useState<string[]>([]);
  const [saved, setSaved] = React.useState("");
  const [limit, setLimit] = React.useState(32);
  const [ignored, setIgnored] = React.useState<string[]>([]);
  const [editing, setEditing] = React.useState<{ iri: string; e: RowEdit } | null>(null);
  const [held, setHeld] = React.useState<string>("");
  const [copied, setCopied] = React.useState("");

  React.useEffect(() => {
    if (!homeId) return;
    setLimit(Number(store(`dhc.nw.limit.${homeId}`)) || 32);
    setIgnored(store(`dhc.nw.ignored.${homeId}`) ?? []);
  }, [homeId]);

  const loadSources = React.useCallback(async (pick?: string) => {
    const c = (await configurations(homeId)) as { live?: string; versions?: Array<{ id: string; version?: string }>; options?: Array<{ id: string; label?: string; status?: string }> };
    const list: Source[] = [];
    if (c?.live) list.push({ id: c.live, name: t("bd.live", { v: c.versions?.find((v) => v.id === c.live)?.version ?? "" }), option: false });
    for (const o of c?.options ?? []) if (o.status === "open") list.push({ id: o.id, name: t("bd.option", { name: o.label || o.id }), option: true });
    setSources(list);
    setSource(pick ?? [...list].reverse().find((x) => x.option)?.id ?? list[0]?.id ?? "");
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId) return;
    setSources(null); setData(null); setError(""); setProblems([]); setSaved(""); setEditing(null); setHeld("");
    loadSources().catch((e) => { setError(message(e)); setSources([]); });
  }, [homeId, loadSources]);

  const reload = React.useCallback(async (id: string) => {
    const [n, b, s] = await Promise.all([
      homeNetwork(homeId, id, { reservationLimit: limit }),
      homeBoards(homeId, id, { types: !fns.length, lang }).catch(() => null),
      homeSpaces(homeId, id).catch(() => null),
    ]);
    if (b?.types?.functions) setFns(b.types.functions);
    if (b?.devices) setAll(b.devices);
    if (s?.tree) setRooms(flatten(s.tree as Tree).filter((x) => x.n.kind === "room").map((x) => ({ id: x.n.id, label: x.n.label, floor: x.parent?.kind === "level" ? x.parent.label : "" })));
    return n as Loaded;
  }, [homeId, limit, lang, fns.length]);

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setData(null); setProblems([]); setEditing(null); setHeld("");
    reload(source).then((n) => live && setData(n)).catch((e) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, source]); // eslint-disable-line react-hooks/exhaustive-deps

  const editable = data?.kind === "option";
  const net = data?.network;

  /** Send ops: into the open option, or into a new one made from the live configuration. */
  const apply = async (ops: Op[]): Promise<boolean> => {
    if (!data || !ops.length) return false;
    setBusy(true); setError(""); setProblems([]);
    try {
      const r = await changeHomeNetwork(homeId, editable
        ? { option: data.id, baseVersion: Number(data.version), ops, reservationLimit: limit }
        : { ops, label: t("nw.newOption"), reservationLimit: limit });
      if (r.status === "ok") {
        if (!editable) await loadSources(r.option || undefined);
        const fresh = { ...r, id: r.option, kind: "option", version: String(r.version), scan: data.scan } as Loaded;
        setData(fresh);
        setSaved(String(r.version));
        // the scan's statuses are worked out by the cloud: read them again for the new addresses
        homeNetwork(homeId, r.option, { reservationLimit: limit }).then((n: Loaded) => setData(n)).catch(() => undefined);
        homeBoards(homeId, r.option, {}).then((b: { devices?: ConfigDevice[] }) => b?.devices && setAll(b.devices)).catch(() => undefined);
        return true;
      }
      if (r.status === "conflict") {
        setError(t("bd.conflict"));
        setData({ ...r, id: r.option, kind: "option", version: String(r.version), scan: data.scan });
      } else setProblems(r.problems ?? []);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
    return false;
  };

  if (!home) return <p className="ov-dim">{t("bd.noHome")}</p>;
  if (sources === null) return <p className="ov-dim">…</p>;

  const byIri = new Map((net?.devices ?? []).map((d) => [d.iri, d]));
  const unknown = (data?.scan?.unknown ?? []).filter((s) => !ignored.includes(scanKey(s)));
  const outside = all.filter((d) => !byIri.has(d.iri));
  const unmounted = (net?.devices ?? []).filter((d) => !d.mount);
  const infra = (net?.devices ?? []).filter((d) => d.role === "infrastructure");
  const roomSelect = (value: string, onChange: (v: string) => void, none = t("nw.noRoom")) => (
    <select className="inv-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {[...new Set(rooms.map((r) => r.floor))].map((floor) => (
        <optgroup key={floor} label={floor || t("cap.noFloor")}>
          {rooms.filter((r) => r.floor === floor).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
  const symOf = (d: { functions: string[] }) => symbolOf(fns, (d.functions[0] ?? "").split("/other:")[0]);

  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); window.setTimeout(() => setCopied(""), 1500); } catch { /* no clipboard */ }
  };
  const ignore = (s: ScanDevice) => { const next = [...ignored, scanKey(s)]; setIgnored(next); keep(`dhc.nw.ignored.${homeId}`, next); };

  return (
    <div className="nw">
      <div className="sp-bar nw-noprint">
        {sources.length > 0 && (
          <label className="sp-field">
            <span>{t("bd.source")}</span>
            <select className="inv-select" value={source} disabled={busy} onChange={(e) => setSource(e.target.value)}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        {data && <span className="ov-dim sp-state">{editable ? t("bd.editing") : t("nw.liveHint")}</span>}
        {editable && <Link className="ov-btn ov-btn--ghost" to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("bd.promote")}</Link>}
        {busy ? <span className="ov-dim">{t("bd.saving")}</span> : saved && saved === String(data?.version) && <span className="sp-saved">✓ {t("bd.saved", { v: saved })}</span>}
      </div>

      {!sources.length && <p className="ov-dim">{t("nw.noConfig")}</p>}
      {error && <p className="ov-err nw-noprint" onClick={() => setError("")}>{error}</p>}
      {problems.length > 0 && <ul className="ov-err sp-problems nw-noprint">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      {sources.length > 0 && !data && !error && <p className="ov-dim">…</p>}

      {data && net && (
        <div className="nw-grid">
          <section className="nw-panel nw-noprint">
            <h2 className="nw-h">{t("nw.settings")}</h2>
            <Settings key={`${data.id}:${data.version}`} t={t} net={net} busy={busy} limit={limit}
              onLimit={(n) => { setLimit(n); keep(`dhc.nw.limit.${homeId}`, n); }}
              onSave={(op) => void apply([op])} />
            {net.gateway && <p className="ov-dim nw-small">{t("nw.gateway", { name: net.gateway.label, ip: net.gateway.ip ?? "?" })}</p>}
          </section>

          <section className="nw-panel nw-noprint">
            <h2 className="nw-h">{t("nw.findings", { n: data.findings.length })}</h2>
            {!data.findings.length && <p className="ov-dim nw-small">{t("nw.noFindings")}</p>}
            <ul className="nw-findings">
              {data.findings.map((f, i) => <li key={i} className={`nw-f nw-f--${f.level}`}>{f.message}</li>)}
            </ul>
            {data.suggestion.ops.length > 0 && (
              <div className="nw-suggest">
                <p className="nw-small">{t("nw.suggestion", { n: data.suggestion.ops.length })}</p>
                <ul className="nw-small ov-dim">
                  {data.suggestion.ops.map((o, i) => <li key={i}>{byIri.get(String(o.device))?.label ?? "?"} → {String(o.ip)} ({t(`nw.addr.${String(o.addressing)}`)})</li>)}
                </ul>
                <button type="button" className="ov-btn ov-btn--primary" disabled={busy} onClick={() => void apply([{ op: "suggestAddresses" }])}>{t("nw.applySuggestion")}</button>
              </div>
            )}
            {data.suggestion.left.length > 0 && <p className="ov-dim nw-small">{data.suggestion.left.join(" ")}</p>}
          </section>

          <section className="nw-panel nw-wide nw-noprint">
            <h2 className="nw-h">{t("nw.devices")}</h2>
            {data.scan
              ? <p className="ov-dim nw-small">{t("nw.scanAt", { at: new Date(data.scan.at).toLocaleString(lang) })}</p>
              : <p className="ov-dim nw-small">{t("nw.noScan")}</p>}
            <div className="nw-table-wrap">
              <table className="nw-table">
                <thead>
                  <tr>
                    <th>{t("nw.device")}</th><th>{t("nw.room")}</th><th>{t("nw.addressing")}</th><th>{t("nw.ip")}</th><th>{t("nw.mac")}</th>
                    <th>{t("nw.hostname")}</th><th>{t("nw.uplink")}</th><th>{t("nw.cabinet")}</th><th>{t("nw.scan")}</th><th />
                  </tr>
                </thead>
                <tbody>
                  {net.devices.map((d) => editing?.iri === d.iri
                    ? <EditRow key={d.iri} t={t} d={d} e={editing.e} net={net} infra={infra} busy={busy}
                      onChange={(e) => setEditing({ iri: d.iri, e })} onCancel={() => setEditing(null)}
                      onSave={async () => { if (await apply(rowOps(d, editing.e))) setEditing(null); }}
                      onLeave={async () => { if (await apply([{ op: "leaveNetwork", device: d.iri }])) setEditing(null); }} />
                    : (
                      <tr key={d.iri} className={findingsOf(data.findings, d.iri).some((f) => f.level === "error") ? "is-error" : ""}>
                        <td>
                          <span className="nw-dev"><Sym id={symOf(d)} className="nw-sym" />{d.label}</span>
                          {d.role === "infrastructure" && <small className="nw-tag">{t("nw.infra")}</small>}
                          {d.toVerify && <small className="nw-tag nw-tag--plan">{t("nw.planned")}</small>}
                        </td>
                        <td>{d.room?.label ?? <span className="ov-dim">—</span>}</td>
                        <td>{d.addressing ? t(`nw.addr.${d.addressing}`) : <span className="ov-dim">—</span>}</td>
                        <td className="nw-mono">{d.ip ?? ""}</td>
                        <td className="nw-mono">{d.mac ?? ""}</td>
                        <td className="nw-mono">{d.hostname ?? ""}</td>
                        <td>{d.uplink ? `${d.uplink.label}${d.uplink.medium ? ` · ${t(`nw.medium.${d.uplink.medium}`)}` : ""}` : ""}</td>
                        <td>{d.mount ? `${net.cabinets.find((c) => c.iri === d.mount!.cabinet)?.label ?? ""} · ${d.mount.position}` : ""}</td>
                        <td><ScanCell t={t} s={statusOf(data.scan, d.iri)} /></td>
                        <td><button type="button" className="ov-btn ov-btn--ghost nw-small" disabled={busy || !!editing} onClick={() => setEditing({ iri: d.iri, e: rowOf(d) })}>{t("nw.edit")}</button></td>
                      </tr>
                    ))}
                  {!net.devices.length && <tr><td colSpan={10} className="ov-dim">{t("nw.noDevices")}</td></tr>}
                </tbody>
              </table>
            </div>
            {outside.length > 0 && <AddExisting t={t} devices={outside} busy={busy} onAdd={(iri) => void apply([{ op: "setAddress", device: iri, addressing: "dynamic" }])} />}
          </section>

          {data.scan && unknown.length > 0 && (
            <section className="nw-panel nw-wide nw-noprint">
              <h2 className="nw-h">{t("nw.unknown", { n: unknown.length })}</h2>
              <p className="ov-dim nw-small">{t("nw.unknownHint")}</p>
              {unknown.map((s) => {
                const fill = edgeFill(net, s);
                return fill
                  ? (
                    <div key={scanKey(s)} className="nw-unknown">
                      <span className="nw-mono">{s.ip}</span>
                      <span className="nw-mono ov-dim">{s.mac}</span>
                      <span>{t("nw.edgeSeen", { name: s.hostname ?? "" })}</span>
                      <button type="button" className="ov-btn ov-btn--primary nw-small" disabled={busy} onClick={() => void apply(fill)}>{t("nw.edgeFill")}</button>
                    </div>
                  )
                  : <Unknown key={scanKey(s)} t={t} s={s} fns={fns} lang={lang} busy={busy} roomSelect={roomSelect}
                    onAdd={(o) => void apply(fromScanOps(s, o))} onIgnore={() => ignore(s)} />;
              })}
            </section>
          )}

          <section className="nw-panel nw-noprint">
            <h2 className="nw-h">{t("nw.topology")}</h2>
            <Topology t={t} net={net} symOf={symOf} />
          </section>

          <section className="nw-panel nw-noprint">
            <h2 className="nw-h">{t("nw.edge")}</h2>
            {hasServer(net)
              ? <p className="ov-dim nw-small">{t("nw.edgeThere", { name: net.devices.find((d) => d.types.some((x) => /Server$/.test(x)))?.label ?? "" })}</p>
              : <PlanEdge t={t} net={net} busy={busy} roomSelect={roomSelect} onPlan={(o) => void apply(edgePlan(net, { label: t("nw.edgeLabel"), ...o }))} />}
          </section>

          <section className="nw-panel nw-wide nw-noprint">
            <h2 className="nw-h">{t("nw.cabinets")}</h2>
            <p className="ov-dim nw-small">{t("nw.cabinetHint")}</p>
            {held && <p className="cc-held">{t("nw.holding", { name: byIri.get(held)?.label ?? "" })} <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setHeld("")}>{t("cc.cancel")}</button></p>}
            <div className="nw-cabinets">
              {net.cabinets.map((c) => <CabinetView key={c.iri} t={t} c={c} held={held ? byIri.get(held) : undefined} busy={busy} roomSelect={roomSelect}
                onMount={(position) => { const d = held; setHeld(""); if (d) void apply([{ op: "mount", device: d, cabinet: c.iri, position, height: 1 }]); }}
                onUnmount={(iri) => void apply([{ op: "unmount", device: iri }])}
                onChange={(op) => void apply([op])} />)}
              <AddCabinet t={t} busy={busy} roomSelect={roomSelect} onAdd={(op) => void apply([op])} />
            </div>
            {net.cabinets.length > 0 && unmounted.length > 0 && (
              <div className="nw-unmounted">
                <h3 className="cc-sub">{t("nw.unmounted")}</h3>
                {unmounted.map((d) => (
                  <button key={d.iri} type="button" className={`cc-block nw-chip${held === d.iri ? " is-held" : ""}`} disabled={busy}
                    onClick={() => setHeld(held === d.iri ? "" : d.iri)}>
                    <Sym id={symOf(d)} className="cc-sym" /><span>{d.label}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="nw-panel nw-wide nw-print">
            <div className="nw-head-row">
              <h2 className="nw-h">{t("nw.reservations", { n: data.reservations.length, max: limit })}</h2>
              <button type="button" className="ov-btn ov-btn--ghost nw-noprint" onClick={() => window.print()}>{t("nw.print")}</button>
            </div>
            <p className="nw-small">{t("nw.reservationsHint")}</p>
            {!data.reservations.length && <p className="ov-dim nw-small">{t("nw.noReservations")}</p>}
            {data.reservations.length > 0 && (
              <table className="nw-table nw-res">
                <thead><tr><th>{t("nw.description")}</th><th>{t("nw.mac")}</th><th>{t("nw.ip")}</th><th className="nw-noprint" /></tr></thead>
                <tbody>
                  {data.reservations.map((r, i) => (
                    <tr key={i}>
                      <td>{r.hostname || r.label}{r.hostname && <small className="ov-dim"> · {r.label}</small>}</td>
                      <td className="nw-mono">{r.mac ?? <span className="nw-missing">{t("nw.macMissing")}</span>}</td>
                      <td className="nw-mono">{r.ip ?? <span className="nw-missing">—</span>}</td>
                      <td className="nw-noprint">
                        <button type="button" className="ov-btn ov-btn--ghost nw-small" disabled={!r.mac || !r.ip} onClick={() => void copy(`r${i}`, reservationLine(r))}>
                          {copied === `r${i}` ? `✓ ${t("nw.copied")}` : t("nw.copy")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="ov-dim nw-small">{t("nw.leaseNote")}</p>
          </section>
        </div>
      )}
    </div>
  );
};

type TFn = (key: string, vars?: Record<string, unknown>) => string;
type RoomSelect = (value: string, onChange: (v: string) => void, none?: string) => React.ReactNode;

const Settings: React.FC<{ t: TFn; net: NonNullable<Loaded["network"]>; busy: boolean; limit: number; onLimit: (n: number) => void; onSave: (op: Op) => void }> = ({ t, net, busy, limit, onLimit, onSave }) => {
  const [subnet, setSubnet] = React.useState(net.subnet ?? "");
  const [a, setA] = React.useState(net.dhcpStart ?? "");
  const [b, setB] = React.useState(net.dhcpEnd ?? "");
  const changed = subnet !== (net.subnet ?? "") || a !== (net.dhcpStart ?? "") || b !== (net.dhcpEnd ?? "");
  return (
    <form className="nw-form" onSubmit={(e) => {
      e.preventDefault();
      onSave({ op: "setNetwork", subnet: subnet.trim() || null, dhcpStart: a.trim() || null, dhcpEnd: b.trim() || null });
    }}>
      <label><span>{t("nw.subnet")}</span><input className="ov-input nw-mono" placeholder="192.168.1.0/24" value={subnet} onChange={(e) => setSubnet(e.target.value)} /></label>
      <label><span>{t("nw.dhcpStart")}</span><input className="ov-input nw-mono" placeholder="192.168.1.100" value={a} onChange={(e) => setA(e.target.value)} /></label>
      <label><span>{t("nw.dhcpEnd")}</span><input className="ov-input nw-mono" placeholder="192.168.1.199" value={b} onChange={(e) => setB(e.target.value)} /></label>
      <label title={t("nw.limitHint")}><span>{t("nw.limit")}</span>
        <input className="ov-input sp-num" type="number" min={1} max={1024} value={limit} onChange={(e) => onLimit(Math.max(1, Math.min(1024, Number(e.target.value) || 32)))} />
      </label>
      <button type="submit" className="ov-btn ov-btn--primary" disabled={busy || !changed}>{t("nw.save")}</button>
    </form>
  );
};

const ScanCell: React.FC<{ t: TFn; s?: { status: string; seen?: ScanDevice } }> = ({ t, s }) => {
  if (!s) return <span className="ov-dim">—</span>;
  const title = s.seen ? [s.seen.ip, s.seen.mac, s.seen.hostname, s.seen.vendor].filter(Boolean).join(" · ") : "";
  return <span className={`nw-st nw-st--${s.status}`} title={title}>{t(`nw.st.${s.status}`, { ip: s.seen?.ip ?? "" })}</span>;
};

const EditRow: React.FC<{
  t: TFn; d: NetDevice; e: RowEdit; net: NonNullable<Loaded["network"]>; infra: NetDevice[]; busy: boolean;
  onChange: (e: RowEdit) => void; onCancel: () => void; onSave: () => void; onLeave: () => void;
}> = ({ t, d, e, net, infra, busy, onChange, onCancel, onSave, onLeave }) => {
  const bad = rowProblems(e, net, d.iri);
  const set = (k: keyof RowEdit) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...e, [k]: ev.target.value });
  const ops = rowOps(d, e);
  return (
    <tr className="nw-editing">
      <td><strong>{d.label}</strong></td>
      <td>{d.room?.label ?? ""}</td>
      <td>
        <select className="inv-select" value={e.addressing} onChange={set("addressing")}>
          <option value="">—</option>
          {ADDRESSING.map((a) => <option key={a} value={a}>{t(`nw.addr.${a}`)}</option>)}
        </select>
      </td>
      <td><input className={`ov-input nw-mono${bad.includes("ip") ? " is-bad" : ""}`} value={e.ip} onChange={set("ip")} placeholder="192.168.1.20" /></td>
      <td><input className={`ov-input nw-mono${bad.includes("mac") ? " is-bad" : ""}`} value={e.mac} onChange={set("mac")} placeholder="aa:bb:cc:dd:ee:ff" /></td>
      <td><input className={`ov-input nw-mono${bad.includes("hostname") ? " is-bad" : ""}`} value={e.hostname} onChange={set("hostname")} /></td>
      <td>
        <select className="inv-select" value={e.uplink} onChange={set("uplink")}>
          <option value="">—</option>
          {infra.filter((x) => x.iri !== d.iri).map((x) => <option key={x.iri} value={x.iri}>{x.label}</option>)}
        </select>
        {e.uplink && (
          <select className="inv-select" value={e.medium} onChange={set("medium")}>
            <option value="">{t("nw.mediumAny")}</option>
            {MEDIA.map((m) => <option key={m} value={m}>{t(`nw.medium.${m}`)}</option>)}
          </select>
        )}
      </td>
      <td colSpan={2}>{bad.length > 0 && <small className="nw-missing">{bad.map((k) => t(`nw.why.${k}`)).join(" ")}</small>}</td>
      <td className="nw-actions">
        <button type="button" className="ov-btn ov-btn--primary nw-small" disabled={busy || bad.length > 0 || !ops.length} onClick={onSave}>{t("nw.save")}</button>
        <button type="button" className="ov-btn ov-btn--ghost nw-small" onClick={onCancel}>{t("cc.cancel")}</button>
        <button type="button" className="ov-btn ov-btn--ghost nw-small" disabled={busy} title={t("nw.leaveHint")} onClick={onLeave}>{t("nw.leave")}</button>
      </td>
    </tr>
  );
};

const AddExisting: React.FC<{ t: TFn; devices: ConfigDevice[]; busy: boolean; onAdd: (iri: string) => void }> = ({ t, devices, busy, onAdd }) => {
  const [pick, setPick] = React.useState("");
  return (
    <form className="nw-form nw-add" onSubmit={(e) => { e.preventDefault(); if (pick) { onAdd(pick); setPick(""); } }}>
      <label><span>{t("nw.addExisting")}</span>
        <select className="inv-select" value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">…</option>
          {devices.map((d) => <option key={d.iri} value={d.iri}>{d.label}{d.room ? ` · ${d.room.label}` : ""}</option>)}
        </select>
      </label>
      <button type="submit" className="ov-btn ov-btn--ghost" disabled={busy || !pick}>{t("bd.add")}</button>
    </form>
  );
};

const Unknown: React.FC<{
  t: TFn; s: ScanDevice; fns: Fn[]; lang: "en" | "de" | "fr"; busy: boolean; roomSelect: RoomSelect;
  onAdd: (o: { label: string; functions: string[]; room?: string }) => void; onIgnore: () => void;
}> = ({ t, s, fns, lang, busy, roomSelect, onAdd, onIgnore }) => {
  const [open, setOpen] = React.useState(false);
  const [label, setLabel] = React.useState(s.hostname || s.vendor || s.ip);
  const [fn, setFn] = React.useState("");
  const [room, setRoom] = React.useState("");
  const leaves = fns.filter((f) => f.level === 3);
  return (
    <div className="nw-unknown">
      <span className="nw-mono">{s.ip}</span>
      <span className="nw-mono ov-dim">{s.mac ?? ""}</span>
      <span>{[s.hostname, s.vendor, s.role].filter(Boolean).join(" · ")}</span>
      {!open ? (
        <span className="nw-actions">
          <button type="button" className="ov-btn ov-btn--ghost nw-small" disabled={busy} onClick={() => setOpen(true)}>{t("nw.addToConfig")}</button>
          <button type="button" className="ov-btn ov-btn--ghost nw-small" onClick={onIgnore}>{t("nw.ignore")}</button>
        </span>
      ) : (
        <form className="nw-form nw-unknown-form" onSubmit={(e) => { e.preventDefault(); if (label.trim() && fn) onAdd({ label, functions: [fn], room: room || undefined }); }}>
          <input className="ov-input" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} aria-label={t("nw.device")} />
          <select className="inv-select" value={fn} onChange={(e) => setFn(e.target.value)} aria-label={t("nw.function")}>
            <option value="">{t("nw.function")}…</option>
            {leaves.map((f) => <option key={f.code} value={f.code}>{fnLabel(fns, f.code, lang)}</option>)}
          </select>
          {roomSelect(room, setRoom)}
          <button type="submit" className="ov-btn ov-btn--primary nw-small" disabled={busy || !label.trim() || !fn}>{t("bd.add")}</button>
          <button type="button" className="ov-btn ov-btn--ghost nw-small" onClick={() => setOpen(false)}>{t("cc.cancel")}</button>
        </form>
      )}
    </div>
  );
};

const Topology: React.FC<{ t: TFn; net: NonNullable<Loaded["network"]>; symOf: (d: NetDevice) => string | undefined }> = ({ t, net, symOf }) => {
  const { roots, apart } = topology(net);
  const draw = (n: Node): React.ReactNode => (
    <li key={n.device.iri}>
      <span className="nw-node">
        {n.medium && <small className={`nw-link nw-link--${n.medium}`}>{t(`nw.medium.${n.medium}`)}</small>}
        <Sym id={symOf(n.device)} className="nw-sym" />{n.device.label}
        {n.device.ip && <small className="nw-mono ov-dim"> {n.device.ip}</small>}
      </span>
      {n.children.length > 0 && <ul>{n.children.map(draw)}</ul>}
    </li>
  );
  if (!roots.length && !apart.length) return <p className="ov-dim nw-small">{t("nw.noDevices")}</p>;
  return (
    <div className="nw-tree">
      {roots.length > 0 ? <ul>{roots.map(draw)}</ul> : <p className="ov-dim nw-small">{t("nw.noLinks")}</p>}
      {apart.length > 0 && <p className="ov-dim nw-small">{t("nw.apart", { names: apart.map((d) => d.label).join(", ") })}</p>}
    </div>
  );
};

const PlanEdge: React.FC<{ t: TFn; net: NonNullable<Loaded["network"]>; busy: boolean; roomSelect: RoomSelect; onPlan: (o: { cabinet?: Cabinet; room?: string }) => void }> = ({ t, net, busy, roomSelect, onPlan }) => {
  const [cab, setCab] = React.useState(net.cabinets[0]?.iri ?? "");
  const [room, setRoom] = React.useState("");
  const cabinet = net.cabinets.find((c) => c.iri === cab);
  return (
    <div className="nw-form">
      <p className="nw-small">{t("nw.edgeHint")}</p>
      {net.cabinets.length > 0 && (
        <label><span>{t("nw.cabinet")}</span>
          <select className="inv-select" value={cab} onChange={(e) => setCab(e.target.value)}>
            <option value="">{t("nw.noCabinet")}</option>
            {net.cabinets.map((c) => <option key={c.iri} value={c.iri}>{c.label}</option>)}
          </select>
        </label>
      )}
      {!cabinet && <label><span>{t("nw.room")}</span>{roomSelect(room, setRoom)}</label>}
      {cabinet && freePosition(cabinet) === null && <small className="nw-missing">{t("nw.why.full")}</small>}
      <button type="button" className="ov-btn ov-btn--primary" disabled={busy} onClick={() => onPlan({ cabinet, room: room || undefined })}>{t("nw.planEdge")}</button>
    </div>
  );
};

const CabinetView: React.FC<{
  t: TFn; c: Cabinet; held?: NetDevice; busy: boolean; roomSelect: RoomSelect;
  onMount: (position: number) => void; onUnmount: (iri: string) => void; onChange: (op: Op) => void;
}> = ({ t, c, held, busy, roomSelect, onMount, onUnmount, onChange }) => {
  const [settings, setSettings] = React.useState(false);
  const [label, setLabel] = React.useState(c.label);
  const [size, setSize] = React.useState(c.size);
  const [room, setRoom] = React.useState(c.room?.iri ?? "");
  const [sure, setSure] = React.useState(false);
  const target = (position: number) => {
    if (!held) return {};
    const why = mayMount(c, position, 1, held.iri);
    return { className: why ? " is-no" : " is-ok", onClick: why ? undefined : () => onMount(position), title: why ? t(`nw.why.${why}`) : t("nw.mountHere") };
  };
  const chip = (d: { iri: string; label: string }) => (
    <span key={d.iri} className="nw-mounted">{d.label}
      <button type="button" className="cc-x" aria-label={t("nw.unmount")} title={t("nw.unmount")} disabled={busy} onClick={(e) => { e.stopPropagation(); onUnmount(d.iri); }}>×</button>
    </span>
  );
  return (
    <div className={`nw-cab nw-cab--${c.form}`}>
      <div className="nw-head-row">
        <strong>{c.label}</strong>
        <small className="ov-dim">{t(c.form === "rack" ? "nw.rackOf" : "nw.shelfOf", { n: c.size })}{c.room ? ` · ${c.room.label}` : ` · ${t("nw.noRoom")}`}</small>
        <button type="button" className="ov-btn ov-btn--ghost nw-small" onClick={() => setSettings(!settings)}>{t("nw.edit")}</button>
      </div>
      {settings && (
        <form className="nw-form" onSubmit={(e) => {
          e.preventDefault();
          onChange({ op: "setCabinet", cabinet: c.iri, label: label.trim() || c.label, size, room: room || null });
          setSettings(false);
        }}>
          <input className="ov-input" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} aria-label={t("nw.cabinetName")} />
          <label><span>{t(c.form === "rack" ? "nw.units" : "nw.shelves")}</span>
            <input className="ov-input sp-num" type="number" min={1} max={c.form === "rack" ? 48 : 12} value={size} onChange={(e) => setSize(Number(e.target.value) || c.size)} />
          </label>
          <label><span>{t("nw.room")}</span>{roomSelect(room, setRoom)}</label>
          <button type="submit" className="ov-btn ov-btn--primary nw-small" disabled={busy}>{t("nw.save")}</button>
          {sure
            ? <button type="button" className="ov-btn ov-btn--ghost nw-small" disabled={busy} onClick={() => onChange({ op: "removeCabinet", cabinet: c.iri })}>{t("nw.removeSure")}</button>
            : <button type="button" className="ov-btn ov-btn--ghost nw-small" onClick={() => setSure(true)}>{t("nw.removeCabinet")}</button>}
        </form>
      )}
      <div className="nw-slots">
        {slots(c).map((s) => {
          if (s.covered) return null;
          const tg = target(s.position);
          const h = s.device?.height ?? 1;
          return (
            <div key={s.position} className={`nw-slot${tg.className ?? ""}`} style={c.form === "rack" ? { minHeight: 26 * h } : undefined} onClick={tg.onClick} title={tg.title}>
              <span className="nw-pos">{c.form === "rack" ? `U${s.position}${h > 1 ? `–${s.position + h - 1}` : ""}` : t("nw.shelfN", { n: s.position })}</span>
              <span className="nw-slot-body">
                {s.device && chip(s.device)}
                {(s.devices ?? []).map(chip)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const AddCabinet: React.FC<{ t: TFn; busy: boolean; roomSelect: RoomSelect; onAdd: (op: Op) => void }> = ({ t, busy, roomSelect, onAdd }) => {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<"shelf" | "rack">("shelf");
  const [label, setLabel] = React.useState("");
  const [size, setSize] = React.useState(3);
  const [room, setRoom] = React.useState("");
  if (!open) return <button type="button" className="cc-add nw-cab nw-cab--new" disabled={busy} onClick={() => setOpen(true)}>+ {t("nw.addCabinet")}</button>;
  return (
    <form className="nw-cab nw-form" onSubmit={(e) => {
      e.preventDefault();
      onAdd({ op: "addCabinet", label: label.trim() || t(form === "rack" ? "nw.rack" : "nw.shelf"), form, size, ...(room ? { room } : {}) });
      setOpen(false); setLabel("");
    }}>
      <label><span>{t("nw.form")}</span>
        <select className="inv-select" value={form} onChange={(e) => { const f = e.target.value as "shelf" | "rack"; setForm(f); setSize(f === "rack" ? 6 : 3); }}>
          <option value="shelf">{t("nw.shelf")}</option>
          <option value="rack">{t("nw.rack")}</option>
        </select>
      </label>
      <input className="ov-input" placeholder={t(form === "rack" ? "nw.rack" : "nw.shelf")} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} aria-label={t("nw.cabinetName")} />
      <label><span>{t(form === "rack" ? "nw.units" : "nw.shelves")}</span>
        <input className="ov-input sp-num" type="number" min={1} max={form === "rack" ? 48 : 12} value={size} onChange={(e) => setSize(Number(e.target.value) || 1)} />
      </label>
      <label><span>{t("nw.room")}</span>{roomSelect(room, setRoom, t("nw.roomLater"))}</label>
      <span className="cc-row">
        <button type="submit" className="ov-btn ov-btn--primary" disabled={busy}>{t("bd.add")}</button>
        <button type="button" className="ov-btn ov-btn--ghost" onClick={() => setOpen(false)}>{t("cc.cancel")}</button>
      </span>
    </form>
  );
};
