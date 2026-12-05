// Writes demo/fixture.js: a made-up home with a ZHA and a Zigbee2MQTT network, in the same shape as the
// data the card reads from Home Assistant (zha/devices, device and area registry, Z2M raw networkmap).
// Used by preview.html (live demo) and the README screenshots. Usage: node tools/make_demo_fixture.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const AREAS = ["Living room", "Kitchen", "Hallway", "Office", "Bedroom", "Kids room", "Bathroom", "Garage", "Garden", "Basement", "Attic"];
const areaId = (name) => name.toLowerCase().replace(/ /g, "_");
const areas = Object.fromEntries(AREAS.map((n) => [areaId(n), { area_id: areaId(n), name: n }]));
const devices = {};
const hex = (n, len) => n.toString(16).padStart(len, "0");

/* ---------------- ZHA ---------------- */
// [key, name, area, vendor, model, type, power, parent, lqi to parent]
const ZHA = [
  ["c", "SkyConnect coordinator", null, "Nabu Casa", "Home Assistant Connect ZBT-1", "Coordinator", "Mains", null, 0],
  ["r1", "Living room ceiling light", "Living room", "IKEA of Sweden", "TRADFRI bulb E27 WS globe 1055lm", "Router", "Mains", "c", 214],
  ["r2", "Kitchen plug", "Kitchen", "IKEA of Sweden", "INSPELNING Smart plug", "Router", "Mains", "c", 186],
  ["r3", "Hallway repeater", "Hallway", "IKEA of Sweden", "TRADFRI signal repeater", "Router", "Mains", "c", 158],
  ["r4", "Office desk lamp", "Office", "Signify Netherlands B.V.", "LWA017", "Router", "Mains", "c", 122],
  ["r5", "Bedroom plug", "Bedroom", "IKEA of Sweden", "TRETAKT Smart plug", "Router", "Mains", "r3", 171],
  ["r6", "Garage plug", "Garage", "SONOFF", "S26R2ZB", "Router", "Mains", "r2", 133],
  ["r7", "Garden outdoor plug", "Garden", "LEDVANCE", "Outdoor Plug", "Router", "Mains", "r6", 44],
  ["r8", "Basement repeater", "Basement", "IKEA of Sweden", "TRADFRI signal repeater", "Router", "Mains", "r2", 97],
  ["r9", "Kids room light", "Kids room", "IKEA of Sweden", "TRADFRI bulb E14 WS opal 470lm", "Router", "Mains", "r5", 148],
  ["r10", "Attic plug", "Attic", "SONOFF", "S26R2ZB", "Router", "Mains", "r9", 81],
  ["e1", "Living room motion", "Living room", "LUMI", "lumi.sensor_motion.aq2", "EndDevice", "Battery or Unknown", "r1", 196],
  ["e2", "Living room TRV", "Living room", "Danfoss", "eTRV0100", "EndDevice", "Battery or Unknown", "r1", 168],
  ["e3", "Living room remote", "Living room", "IKEA of Sweden", "TRADFRI remote control", "EndDevice", "Battery or Unknown", "r1", 205],
  ["e4", "Kitchen leak sensor", "Kitchen", "LUMI", "lumi.sensor_wleak.aq1", "EndDevice", "Battery or Unknown", "r2", 142],
  ["e5", "Kitchen temperature", "Kitchen", "LUMI", "lumi.weather", "EndDevice", "Battery or Unknown", "r2", 177],
  ["e6", "Front door", "Hallway", "LUMI", "lumi.sensor_magnet.aq2", "EndDevice", "Battery or Unknown", "r3", 151],
  ["e7", "Hallway motion", "Hallway", "IKEA of Sweden", "TRADFRI motion sensor", "EndDevice", "Battery or Unknown", "r3", 139],
  ["e8", "Office TRV", "Office", "Danfoss", "eTRV0100", "EndDevice", "Battery or Unknown", "r4", 103],
  ["e9", "Office window", "Office", "LUMI", "lumi.sensor_magnet.aq2", "EndDevice", "Battery or Unknown", "r4", 88],
  ["e10", "Bedroom TRV", "Bedroom", "Danfoss", "eTRV0100", "EndDevice", "Battery or Unknown", "r5", 160],
  ["e11", "Bedroom button", "Bedroom", "IKEA of Sweden", "SOMRIG shortcut button", "EndDevice", "Battery or Unknown", "r5", 182],
  ["e12", "Kids room TRV", "Kids room", "Danfoss", "eTRV0100", "EndDevice", "Battery or Unknown", "r9", 129],
  ["e13", "Kids room temperature", "Kids room", "SONOFF", "SNZB-02D", "EndDevice", "Battery or Unknown", "r9", 117],
  ["e14", "Bathroom humidity", "Bathroom", "SONOFF", "SNZB-02D", "EndDevice", "Battery or Unknown", "r5", 74],
  ["e15", "Garage door", "Garage", "SONOFF", "SNZB-04", "EndDevice", "Battery or Unknown", "r6", 112],
  ["e16", "Garden soil sensor", "Garden", "_TZE200_myd45weu", "TS0601", "EndDevice", "Battery or Unknown", "r7", 38],
  ["e17", "Basement leak sensor", "Basement", "LUMI", "lumi.sensor_wleak.aq1", "EndDevice", "Battery or Unknown", "r8", 90],
  ["e18", "Basement motion", "Basement", "SONOFF", "SNZB-03", "EndDevice", "Battery or Unknown", "r8", 66],
  ["e19", "Attic temperature", "Attic", "LUMI", "lumi.weather", "EndDevice", "Battery or Unknown", "r10", 59],
  ["e20", "Shed door", "Garden", "LUMI", "lumi.sensor_magnet.aq2", "EndDevice", "Battery or Unknown", null, 0],
];
// Extra router-to-router links besides the parent link: [a, b, lqi]
const ZHA_EXTRA = [["r1", "r2", 120], ["r1", "r4", 92], ["r3", "r9", 64], ["r4", "r5", 48], ["r2", "r3", 101], ["r8", "r6", 70], ["r5", "r10", 40]];

const zhaIeee = (i) => `a4:c1:38:00:00:${hex(0x10 + i, 2)}:${hex((i * 37) % 256, 2)}:${hex((i * 91 + 7) % 256, 2)}`;
const zha = ZHA.map(([key, name, area, vendor, model, type, power], i) => ({
  key, ieee: zhaIeee(i), nwk: key === "c" ? 0 : 0x1000 + i * 0x0a3b % 0xe000, manufacturer: vendor, model, name: `${vendor} ${model}`,
  power_source: power, device_type: type, available: key !== "e20", lqi: null, neighbors: [], routes: [],
  user_given_name: null, device_reg_id: `zha_dev_${key}`, area_id: area ? areaId(area) : null,
}));
const zk = Object.fromEntries(zha.map((d) => [d.key, d]));
const nb = (owner, other, rel, lqi) => owner.neighbors.push({
  device_type: other.device_type, relationship: rel, ieee: other.ieee, nwk: "0x" + hex(other.nwk, 4).toUpperCase(),
  rx_on_when_idle: other.device_type === "EndDevice" ? "Off" : "On", depth: "1", lqi: String(lqi),
});
const jitter = (lqi, k) => Math.max(1, Math.min(255, lqi + ((k * 13) % 11) - 5));
ZHA.forEach(([key, , , , , type, , parent, lqi], i) => {
  if (!parent) return;
  const d = zk[key], p = zk[parent];
  if (type === "EndDevice") { nb(p, d, "Child", lqi); nb(d, p, "Parent", jitter(lqi, i)); }
  else { nb(p, d, "Sibling", lqi); nb(d, p, "Sibling", jitter(lqi, i)); d.routes.push({ dest_nwk: "0x0000", route_status: "Active", next_hop: "0x" + hex(p.nwk, 4).toUpperCase() }); }
  d.lqi = lqi;
});
ZHA_EXTRA.forEach(([a, b, lqi], i) => { nb(zk[a], zk[b], "Sibling", lqi); nb(zk[b], zk[a], "Sibling", jitter(lqi, i)); });
for (const d of zha) {
  devices[d.device_reg_id] = { id: d.device_reg_id, name: d.name, name_by_user: ZHA.find((x) => x[0] === d.key)[1],
    area_id: d.area_id, manufacturer: d.manufacturer, model: d.model, model_id: null, hw_version: null,
    connections: [["zigbee", d.ieee]], identifiers: [["zha", d.ieee]] };
  delete d.key;
}

/* ---------------- Zigbee2MQTT ---------------- */
const Z2M = [
  ["c", "Coordinator", null, "Texas Instruments", "CC2652P", "Coordinator", "Mains (single phase)", null, 0],
  ["r1", "Dining room pendant", "Kitchen", "Philips", "929003045401", "Router", "Mains (single phase)", "c", 198],
  ["r2", "Stairs light strip", "Hallway", "Gledopto", "GL-C-008P", "Router", "Mains (single phase)", "c", 162],
  ["r3", "Washing machine plug", "Basement", "Aqara", "SP-EUC01", "Router", "Mains (single phase)", "r2", 109],
  ["r4", "Patio light", "Garden", "Philips", "1743030P7", "Router", "Mains (single phase)", "r1", 77],
  ["r5", "Upstairs repeater", "Attic", "IKEA", "E1746", "Router", "Mains (single phase)", "r2", 140],
  ["e1", "Dining room button", "Kitchen", "IKEA", "E2213", "EndDevice", "Battery", "r1", 188],
  ["e2", "Fridge door", "Kitchen", "Aqara", "MCCGQ11LM", "EndDevice", "Battery", "r1", 154],
  ["e3", "Stairs motion", "Hallway", "Philips", "9290012607", "EndDevice", "Battery", "r2", 131],
  ["e4", "Laundry leak sensor", "Basement", "Aqara", "SJCGQ11LM", "EndDevice", "Battery", "r3", 96],
  ["e5", "Laundry humidity", "Basement", "Aqara", "WSDCGQ11LM", "EndDevice", "Battery", "r3", 84],
  ["e6", "Patio motion", "Garden", "Philips", "9290019758", "EndDevice", "Battery", "r4", 52],
  ["e7", "Mailbox", "Garden", "Aqara", "MCCGQ11LM", "EndDevice", "Battery", "r4", 31],
  ["e8", "Attic window", "Attic", "Aqara", "MCCGQ11LM", "EndDevice", "Battery", "r5", 119],
  ["e9", "Attic smoke detector", "Attic", "Heiman", "HS1SA", "EndDevice", "Battery", "r5", 101],
  ["e10", "Guest room TRV", "Bedroom", "Danfoss", "014G2461", "EndDevice", "Battery", "r5", 72],
];
const Z2M_EXTRA = [["r1", "r2", 115], ["r3", "r5", 58], ["r1", "r4", 44]];
const z2mIeee = (i) => `0x00158d0000${hex(0x20 + i, 2)}${hex((i * 53) % 256, 2)}${hex((i * 29 + 3) % 256, 2)}`;
const z2mNodes = Z2M.map(([key, name, , vendor, model, type, power], i) => ({
  key, ieeeAddr: z2mIeee(i), networkAddress: key === "c" ? 0 : 0x2000 + i * 0x0b17 % 0xd000, friendlyName: name, type,
  definition: key === "c" ? undefined : { model, vendor, description: "" }, powerSource: power, failed: [],
}));
const nk = Object.fromEntries(z2mNodes.map((n) => [n.key, n]));
const links = [];
// The link target is the device whose table was read, the source the neighbor it lists (0 parent, 1 child, 2 sibling).
const link = (owner, other, rel, lqi) => links.push({
  source: { ieeeAddr: other.ieeeAddr, networkAddress: other.networkAddress },
  target: { ieeeAddr: owner.ieeeAddr, networkAddress: owner.networkAddress }, linkquality: lqi, lqi, relationship: rel, depth: 1, routes: [],
});
Z2M.forEach(([key, , , , , type, , parent, lqi], i) => {
  if (!parent) return;
  const n = nk[key], p = nk[parent];
  if (type === "EndDevice") link(p, n, 1, lqi);
  else { link(p, n, 2, lqi); link(n, p, 2, jitter(lqi, i)); }
});
Z2M_EXTRA.forEach(([a, b, lqi], i) => { link(nk[a], nk[b], 2, lqi); link(nk[b], nk[a], 2, jitter(lqi, i)); });
Z2M.forEach(([key, name, area, vendor, model]) => {
  const n = nk[key];
  if (key === "c") return;
  const id = `z2m_dev_${key}`;
  devices[id] = { id, name, name_by_user: null, area_id: area ? areaId(area) : null, manufacturer: vendor, model, model_id: null,
    hw_version: null, connections: [], identifiers: [["mqtt", `zigbee2mqtt_${n.ieeeAddr}`]] };
});
z2mNodes.forEach((n) => delete n.key);

mkdirSync("demo", { recursive: true });
const fixture = { zha, devices, areas, z2m: { nodes: z2mNodes, links } };
writeFileSync("demo/fixture.js", "// Made-up demo home, generated by tools/make_demo_fixture.mjs. No real devices.\nwindow.FIXTURE = " + JSON.stringify(fixture) + ";\n");
console.log(`demo/fixture.js: ${zha.length} ZHA + ${z2mNodes.length} Z2M devices`);
