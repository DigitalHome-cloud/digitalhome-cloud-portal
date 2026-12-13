// The network designer's pure parts: the topology, a cabinet's places, a row's
// ops, planning the edge server, taking in a scanned device. Every name and
// address is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  edgeFill, edgePlan, freeHost, freePosition, fromScanOps, hasServer, macText, mayMount, reservationLine, rowOf, rowOps, rowProblems,
  slots, topology, wouldLoop, type Cabinet, type NetDevice, type Network,
} from "../../src/network/model.ts";

const dev = (id: string, x: Partial<NetDevice> = {}): NetDevice => ({
  iri: `urn:x:${id}`, id, label: id, types: ["brick:Equipment"], functions: [], role: "device", inLan: true, ...x,
});
const router = dev("router", { role: "infrastructure", types: ["brick:Network_Router"], ip: "10.0.0.1", addressing: "device" });
const plug = dev("plug", { role: "infrastructure", uplink: { iri: router.iri, label: "router", medium: "ethernet" } });
const ap = dev("ap", { role: "infrastructure", ip: "10.0.0.3", addressing: "device", uplink: { iri: plug.iri, label: "plug", medium: "powerline" } });
const oven = dev("oven", { ip: "10.0.0.20", mac: "aa:bb:cc:00:00:01", uplink: { iri: ap.iri, label: "ap", medium: "wifi-5" } });
const lamp = dev("lamp");
const rack: Cabinet = { iri: "urn:x:rack", id: "rack", label: "Rack", form: "rack", size: 4, room: { iri: "urn:x:room", label: "Hall" },
  devices: [{ iri: router.iri, label: "router", position: 1, height: 2 }] };
const shelf: Cabinet = { iri: "urn:x:shelf", id: "shelf", label: "Shelf", form: "shelf", size: 2, devices: [] };
const net: Network = {
  subnet: "10.0.0.0/24", dhcpStart: "10.0.0.4", dhcpEnd: "10.0.0.9", gateway: { iri: router.iri, label: "router", ip: "10.0.0.1" },
  devices: [router, plug, ap, oven, lamp], cabinets: [rack, shelf],
};

test("the topology hangs each device under its uplink, the router first; the rest apart", () => {
  const { roots, apart } = topology(net);
  assert.equal(roots.length, 1);
  assert.equal(roots[0].device.id, "router");
  assert.equal(roots[0].children[0].device.id, "plug");
  assert.equal(roots[0].children[0].children[0].medium, "powerline");
  assert.equal(roots[0].children[0].children[0].children[0].device.id, "oven");
  assert.deepEqual(apart.map((d) => d.id), ["lamp"]);
});

test("a loop is seen before it is sent", () => {
  assert.equal(wouldLoop(net, router.iri, oven.iri), true);
  assert.equal(wouldLoop(net, lamp.iri, oven.iri), false);
  assert.deepEqual(rowProblems({ ...rowOf(router), uplink: oven.iri }, net, router.iri), ["loop"]);
  assert.deepEqual(rowProblems({ ...rowOf(lamp), ip: "10.0.0.300", mac: "nope", hostname: "-x" }, net, lamp.iri), ["ip", "mac", "hostname"]);
});

test("a rack's units run top to bottom, a two-unit device covers the unit above it", () => {
  const s = slots(rack);
  assert.deepEqual(s.map((x) => x.position), [4, 3, 2, 1]);
  assert.equal(s[2].covered, router.iri);
  assert.equal(s[3].device?.iri, router.iri);
  assert.equal(slots(shelf).length, 2);
});

test("where a device may go in a rack; a shelf takes several", () => {
  assert.equal(mayMount(rack, 2), "taken");
  assert.equal(mayMount(rack, 3), "");
  assert.equal(mayMount(rack, 4, 2), "fit");
  assert.equal(mayMount(rack, 5), "outside");
  assert.equal(mayMount(rack, 1, 2, router.iri), "", "moving a device within its own units");
  assert.equal(freePosition(rack), 3);
  assert.equal(freePosition({ ...rack, size: 2 }), null);
  assert.equal(mayMount({ ...shelf, devices: [{ iri: "a", label: "a", position: 1, height: 1 }] }, 1), "");
});

test("a row's edit becomes setAddress for what changed, and connect or disconnect", () => {
  assert.deepEqual(rowOps(oven, rowOf(oven)), []);
  assert.deepEqual(rowOps(oven, { ...rowOf(oven), ip: "10.0.0.50", addressing: "reserved", mac: "AA-BB-CC-00-00-01" }),
    [{ op: "setAddress", device: oven.iri, ip: "10.0.0.50", addressing: "reserved" }]);
  assert.deepEqual(rowOps(lamp, { ...rowOf(lamp), mac: "AABBCC000002" }), [{ op: "setAddress", device: lamp.iri, mac: "aa:bb:cc:00:00:02" }]);
  assert.deepEqual(rowOps(oven, { ...rowOf(oven), hostname: "", uplink: "" }), [{ op: "disconnect", device: oven.iri }]);
  assert.deepEqual(rowOps(oven, { ...rowOf(oven), ip: "" }), [{ op: "setAddress", device: oven.iri, ip: null }]);
  assert.deepEqual(rowOps(lamp, { ...rowOf(lamp), uplink: ap.iri, medium: "wifi-2.4" }), [{ op: "connect", device: lamp.iri, to: ap.iri, medium: "wifi-2.4" }]);
});

test("a free host skips used addresses; a reservation may lie inside the DHCP range", () => {
  assert.equal(freeHost(net, [2, 9]), "10.0.0.2");
  assert.equal(freeHost(net, [4, 9]), "10.0.0.4", "inside the range .4–.9");
  assert.equal(freeHost({ ...net, devices: [...net.devices, dev("x", { ip: "10.0.0.2" })] }, [2, 9]), "10.0.0.4", ".3 is the ap's, .4 lies in the range");
  assert.equal(freeHost({ ...net, subnet: undefined }, [2, 9]), null);
});

test("planning the edge server: a planned server, reserved in .2–.9, linked to the router, in the cabinet", () => {
  assert.equal(hasServer(net), false);
  const ops = edgePlan(net, { label: "Edge", cabinet: rack });
  assert.deepEqual(ops, [
    { op: "addRoomDevice", ref: "edge", label: "Edge", functions: ["network/controlled/gateway"], cls: "brick:Server", toVerify: true, room: "urn:x:room" },
    { op: "setAddress", device: "$edge", addressing: "reserved", ip: "10.0.0.2", hostname: "dhc-edge" },
    { op: "connect", device: "$edge", to: router.iri, medium: "ethernet" },
    { op: "mount", device: "$edge", cabinet: rack.iri, position: 3, height: 1 },
  ]);
  const bare = edgePlan({ devices: [], cabinets: [] }, { label: "Edge", room: "urn:x:r2" });
  assert.equal(bare.length, 2);
  assert.equal(bare[0].room, "urn:x:r2");
  assert.equal(bare[1].ip, undefined);
  assert.equal(hasServer({ ...net, devices: [dev("s", { types: ["brick:Server"] })] }), true);
});

test("a scanned device taken in stays dynamic, keeps its MAC and a valid hostname only", () => {
  const ops = fromScanOps({ ip: "10.0.0.30", mac: "aa:bb:cc:00:00:09", hostname: "my printer" }, { label: " Printer ", functions: ["office/printer"] });
  assert.deepEqual(ops, [
    { op: "addRoomDevice", ref: "seen", label: "Printer", functions: ["office/printer"] },
    { op: "setAddress", device: "$seen", ip: "10.0.0.30", mac: "aa:bb:cc:00:00:09", addressing: "dynamic" },
  ]);
});

test("a reservation line is description, MAC, address; a MAC reads in any common spelling", () => {
  assert.equal(reservationLine({ label: "Hub", hostname: "hub", mac: "aa:bb:cc:00:00:01", ip: "10.0.0.5" }), "hub\taa:bb:cc:00:00:01\t10.0.0.5");
  assert.equal(reservationLine({ label: "Hub" }), "Hub\t\t");
  assert.equal(macText("AA-BB-CC-00-00-01"), "aa:bb:cc:00:00:01");
  assert.equal(macText("aabb.cc00.0001"), "aa:bb:cc:00:00:01");
  assert.equal(macText("zz"), null);
});

test("the edge in its own scan fills the planned server's MAC, keeping the planned address", () => {
  const planned = { ...net, devices: [...net.devices, dev("edge", { types: ["brick:Server"], role: "infrastructure", ip: "10.0.0.2", addressing: "reserved", toVerify: true })] };
  assert.deepEqual(edgeFill(planned, { ip: "10.0.0.33", mac: "aa:bb:cc:00:00:99", hostname: "edgebox", role: "edge" }),
    [{ op: "setAddress", device: "urn:x:edge", mac: "aa:bb:cc:00:00:99", hostname: "edgebox" }]);
  assert.equal(edgeFill(planned, { ip: "10.0.0.33", mac: "aa:bb:cc:00:00:99", role: "device" }), null);
  assert.equal(edgeFill(net, { ip: "10.0.0.33", mac: "aa:bb:cc:00:00:99", role: "edge" }), null, "no server planned");
});
