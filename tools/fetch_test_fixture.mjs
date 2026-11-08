// Read-only: save raw zha/devices, the device registry and the area registry as a test fixture
// for card-test.html (data/fixture.js). Usage: node tools/fetch_test_fixture.mjs <ha-token-file>
import { readFileSync, writeFileSync } from "node:fs";
const token = readFileSync(process.argv[2], "utf8").trim();
const ws = new WebSocket(`${process.env.HA_WS || "ws://homeassistant.local:8123"}/api/websocket`);
const out = {}; const want = { 1: "zha", 2: "devices", 3: "areas" };
ws.onmessage = (ev) => { const m = JSON.parse(ev.data);
  if (m.type === "auth_required") return ws.send(JSON.stringify({ type: "auth", access_token: token }));
  if (m.type === "auth_ok") {
    ws.send(JSON.stringify({ id: 1, type: "zha/devices" }));
    ws.send(JSON.stringify({ id: 2, type: "config/device_registry/list" }));
    ws.send(JSON.stringify({ id: 3, type: "config/area_registry/list" }));
    return;
  }
  if (want[m.id]) out[want[m.id]] = m.result;
  if (Object.keys(out).length === 3) {
    const nm = JSON.parse(readFileSync("data/z2m_networkmap.json", "utf8"));
    const fixture = { zha: out.zha, devices: Object.fromEntries(out.devices.map((d) => [d.id, d])),
      areas: Object.fromEntries(out.areas.map((a) => [a.area_id, a])), z2m: nm.data.value };
    writeFileSync("data/fixture.js", "window.FIXTURE = " + JSON.stringify(fixture) + ";\n");
    console.log("fixture written"); process.exit(0);
  } };
setTimeout(() => process.exit(1), 30000);
