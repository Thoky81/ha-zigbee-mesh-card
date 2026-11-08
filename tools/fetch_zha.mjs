// Read-only: fetch the ZHA mesh from Home Assistant and write a compact JSON for the mockups.
// Usage: node tools/fetch_zha.mjs <path-to-ha-token-file> <out.json>
// Pulls zha/devices (neighbor tables), the device registry (user names) and the area registry.
import { readFileSync, writeFileSync } from "node:fs";

const [tokenPath, outPath] = process.argv.slice(2);
const token = readFileSync(tokenPath, "utf8").trim();
const ws = new WebSocket(`${process.env.HA_WS || "ws://homeassistant.local:8123"}/api/websocket`);
const pending = new Map();
let nextId = 1;
const call = (type, extra = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, type, ...extra }));
});

ws.onmessage = async (ev) => {
  const m = JSON.parse(ev.data);
  if (m.type === "auth_required") return ws.send(JSON.stringify({ type: "auth", access_token: token }));
  if (m.type === "auth_invalid") { console.error("auth failed"); process.exit(1); }
  if (m.type === "auth_ok") return run();
  const p = pending.get(m.id);
  if (p) { pending.delete(m.id); m.success ? p.resolve(m.result) : p.reject(new Error(m.error?.message)); }
};

async function run() {
  const [devs, registry, areas] = await Promise.all([
    call("zha/devices"), call("config/device_registry/list"), call("config/area_registry/list"),
  ]);
  const regById = Object.fromEntries(registry.map((d) => [d.id, d]));
  const areaName = Object.fromEntries(areas.map((a) => [a.area_id, a.name]));
  const nodes = devs.map((d) => {
    const reg = regById[d.device_reg_id] || {};
    return {
      id: d.ieee,
      nwk: d.nwk,
      name: reg.name_by_user || d.user_given_name || d.name,
      model: d.model,
      vendor: d.manufacturer,
      type: d.device_type,
      lqi: d.lqi,
      available: d.available,
      area: areaName[reg.area_id || d.area_id] || null,
      // Each neighbor row is what THIS device hears from the neighbor.
      neighbors: (d.neighbors || []).map((n) => ({ id: n.ieee, rel: n.relationship, lqi: Number(n.lqi), type: n.device_type })),
    };
  });
  writeFileSync(outPath, JSON.stringify({ source: "zha", fetched: new Date().toISOString(), nodes }, null, 1));
  console.log(`wrote ${nodes.length} nodes to ${outPath}`);
  ws.close();
  process.exit(0);
}
setTimeout(() => { console.error("timeout"); process.exit(1); }, 30000);
