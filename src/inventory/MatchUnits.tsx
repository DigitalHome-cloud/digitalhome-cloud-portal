/**
 * "Match units" on the inventory's Devices tab (darkfactory ADR 0032): which
 * configuration device each unit of the home is. Proposals by room and name,
 * confirmed by the person; a unit left over is picked by hand. The links are
 * written on the devices (rec:assetTag, rec:serialNumber) into a planning
 * option, as every change to the configuration.
 */
import * as React from "react";
import { Link } from "gatsby";
// @ts-ignore — plain JS helpers
import { configurations } from "../utils/homeConfig";
import { startWith } from "../utils/sources";
// @ts-ignore
import { changeHomeBoards, homeBoards } from "../utils/boards";
// @ts-ignore
import { inventoryClient as inv } from "../utils/inventory";
import { useT } from "../labels/i18n";
import { linkOp, proposals, state, unitName, type MDevice, type MUnit, type Op } from "./match";

interface Source { id: string; name: string; option: boolean; scenario?: boolean }
const message = (e: unknown) => (e as { errors?: Array<{ message: string }> })?.errors?.[0]?.message ?? (e as Error)?.message ?? String(e);

export const MatchUnits: React.FC<{ homeId: string; smartHomeId?: string; units: MUnit[] | null }> = ({ homeId, smartHomeId, units }) => {
  const { t } = useT();
  const [sources, setSources] = React.useState<Source[] | null>(null);
  const [source, setSource] = React.useState("");
  const [devices, setDevices] = React.useState<MDevice[] | null>(null);
  const [version, setVersion] = React.useState<{ id: string; kind: string; version: string } | null>(null);
  const [roomIri, setRoomIri] = React.useState<Map<string, string>>(new Map());
  const [off, setOff] = React.useState<Set<string>>(new Set());
  const [pick, setPick] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [done, setDone] = React.useState("");

  const loadSources = React.useCallback(async (want?: string) => {
    const c = (await configurations(homeId)) as { live?: string; versions?: Array<{ id: string; version?: string }>; options?: Array<{ id: string; label?: string; status?: string; scenario?: unknown }> };
    const list: Source[] = [];
    if (c?.live) list.push({ id: c.live, name: t("bd.live", { v: c.versions?.find((v) => v.id === c.live)?.version ?? "" }), option: false });
    for (const o of c?.options ?? []) if (o.status === "open") list.push({ id: o.id, name: t("bd.option", { name: o.label || o.id }), option: true, scenario: !!o.scenario });
    setSources(list);
    setSource(want ?? startWith(list));
  }, [homeId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!homeId) return;
    loadSources().catch((e) => { setError(message(e)); setSources([]); });
    inv.read("rooms", { homeId }).then((rs: Array<{ id: string; spaceIri?: string }>) =>
      setRoomIri(new Map(rs.filter((r) => r.spaceIri).map((r) => [r.id, r.spaceIri!])))).catch(() => undefined);
  }, [homeId, loadSources]);

  React.useEffect(() => {
    if (!homeId || !source) return;
    let live = true;
    setDevices(null);
    homeBoards(homeId, source, {}).then((r: { id: string; kind: string; version: string | number; devices?: MDevice[] }) => {
      if (!live) return;
      setDevices(r.devices ?? []);
      setVersion({ id: r.id, kind: r.kind, version: String(r.version) });
    }).catch((e: unknown) => live && setError(message(e)));
    return () => { live = false; };
  }, [homeId, source]);

  const send = async (ops: Op[], note: string) => {
    if (!version || !ops.length) return;
    setBusy(true); setError(""); setDone("");
    try {
      const option = version.kind === "option";
      const r = await changeHomeBoards(homeId, option
        ? { option: version.id, baseVersion: Number(version.version), ops }
        : { ops, label: t("inv.match.newOption") });
      if (r.status === "ok") {
        if (!option) await loadSources(r.option);
        else {
          setVersion({ id: r.option, kind: "option", version: String(r.version) });
          setDevices((await homeBoards(homeId, r.option, {})).devices ?? []);
        }
        setOff(new Set()); setPick({}); setDone(note);
      } else setError(r.status === "conflict" ? t("bd.conflict") : (r.problems ?? []).join(" "));
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };

  if (!units || sources === null) return null;
  if (!sources.length) return null;
  const s = devices ? state(units, devices) : null;
  const props = devices ? proposals(units, devices, roomIri) : [];
  const proposed = new Set(props.map((p) => p.unit.id));
  const chosen = props.filter((p) => !off.has(p.unit.id));
  const byHand = (s?.loose ?? []).filter((u) => !proposed.has(u.id));
  const picked = Object.entries(pick).filter(([, d]) => d);

  return (
    <div className="invp-card">
      <div className="invp-row" style={{ justifyContent: "space-between" }}>
        <h3>{t("inv.match.title")}</h3>
        <select className="inv-select" value={source} disabled={busy} onChange={(e) => setSource(e.target.value)} aria-label={t("bd.source")}>
          {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <p className="ov-dim">{t("inv.match.intro")}</p>
      {version?.kind === "option" && smartHomeId && <p className="ov-dim">{t("inv.match.inOption")} <Link className="ov-link" to={`/configurations/?home=${encodeURIComponent(smartHomeId)}`}>{t("bd.promote")}</Link></p>}
      {error && <p className="ov-err" role="alert">{error}</p>}
      {done && <p className="ov-msg">{done}</p>}
      {!s ? <p className="ov-dim">…</p> : (
        <>
          {props.length > 0 && (
            <>
              <h4>{t("inv.match.proposed", { n: props.length })}</h4>
              <table className="invp-table">
                <tbody>
                  {props.map((p) => (
                    <tr key={p.unit.id}>
                      <td><input type="checkbox" checked={!off.has(p.unit.id)} aria-label={unitName(p.unit)}
                        onChange={() => setOff((o) => { const n = new Set(o); if (n.has(p.unit.id)) n.delete(p.unit.id); else n.add(p.unit.id); return n; })} /></td>
                      <td>{unitName(p.unit)}{p.unit.serial && <div className="ov-dim invp-code">{p.unit.serial}</div>}</td>
                      <td>→</td>
                      <td>{p.device.label}{p.device.room && <div className="ov-dim">{p.device.room.label}</div>}</td>
                      <td className="ov-dim">{p.sameRoom ? t("inv.match.sameRoom") : ""} {p.words.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="ov-btn ov-btn--primary" disabled={busy || !chosen.length}
                onClick={() => void send(chosen.map((p) => linkOp(p.device.iri, p.unit)), t("inv.match.linked", { n: chosen.length }))}>
                {t("inv.match.link", { n: chosen.length })}</button>
            </>
          )}

          {byHand.length > 0 && s.free.length > 0 && (
            <>
              <h4>{t("inv.match.byHand", { n: byHand.length })}</h4>
              <table className="invp-table">
                <tbody>
                  {byHand.map((u) => (
                    <tr key={u.id}>
                      <td>{unitName(u)}{u.serial && <div className="ov-dim invp-code">{u.serial}</div>}</td>
                      <td>
                        <select className="inv-select" value={pick[u.id] ?? ""} onChange={(e) => setPick({ ...pick, [u.id]: e.target.value })}>
                          <option value="">{t("inv.match.which")}</option>
                          {s.free.filter((d) => !Object.entries(pick).some(([k, v]) => k !== u.id && v === d.iri))
                            .map((d) => <option key={d.iri} value={d.iri}>{d.label}{d.room ? ` · ${d.room.label}` : ""}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="ov-btn ov-btn--ghost" disabled={busy || !picked.length}
                onClick={() => void send(picked.map(([uid, d]) => linkOp(d, units.find((u) => u.id === uid)!)), t("inv.match.linked", { n: picked.length }))}>
                {t("inv.match.link", { n: picked.length })}</button>
            </>
          )}

          {!props.length && !byHand.length && <p className="ov-dim">{t("inv.match.allLinked")}</p>}

          {s.linked.length > 0 && (
            <details>
              <summary>{t("inv.match.linkedList", { n: s.linked.length })}</summary>
              <table className="invp-table">
                <tbody>
                  {s.linked.map(({ device, unit }) => (
                    <tr key={device.iri}>
                      <td>{unit ? unitName(unit) : <span className="ov-dim">{t("inv.match.gone", { id: device.unit!.id })}</span>}</td>
                      <td>→</td>
                      <td>{device.label}{device.room && <div className="ov-dim">{device.room.label}</div>}</td>
                      <td><button type="button" className="ov-btn ov-btn--ghost" disabled={busy}
                        onClick={() => void send([linkOp(device.iri, null)], t("inv.match.unlinked"))}>{t("inv.match.unlink")}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </>
      )}
    </div>
  );
};
