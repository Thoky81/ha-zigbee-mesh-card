/* Zigbee Mesh Card: draws the ZHA and/or Zigbee2MQTT mesh as a tree from the coordinator.
 * Three layouts the viewer can switch between: tree, radial, list. The choice is remembered per browser.
 *
 * Data sources (both need an admin user):
 *  - ZHA: the `zha/devices` WebSocket command (neighbor tables).
 *  - Z2M: the card publishes `<base>/bridge/request/networkmap` with mqtt.publish and listens for
 *    `<base>/bridge/response/networkmap` through the `mqtt/subscribe` WebSocket command.
 *    A scan takes minutes, so the last result is cached in the browser.
 */
(() => {
const VERSION = '1.3.0';
const TAG = 'zigbee-mesh-card';
const VIEWS = ['tree', 'radial', 'list'];
const DEFAULTS = {
  title: '',
  networks: ['zha', 'z2m'],
  view: 'tree',
  z2m_base_topic: 'zigbee2mqtt',
  height: 'auto',          // px, 'fill' (fill the window below the card's top) or 'auto' (fill in a panel view, else 600)
  language: '',
  battery_library: true,   // look up battery types in the Battery Notes device library when Battery Notes isn't set up
  battery_low: 20,         // % at or below which a battery counts as low
  wheel_zoom: true,        // mouse wheel zooms the tree and radial layouts (drag to pan)
};
const BATTERY_LIBRARY_URLS = [
  'https://cdn.jsdelivr.net/gh/andrew-codechimp/HA-Battery-Notes@main/library/library.json',
  'https://raw.githubusercontent.com/andrew-codechimp/HA-Battery-Notes/main/library/library.json',
];
const BATTERY_LIBRARY_TTL_MS = 7 * 24 * 3600 * 1000;
const ZOOM_MIN = 0.3, ZOOM_MAX = 4;
const Z2M_SCAN_TIMEOUT_MS = 6 * 60 * 1000;
const Z2M_REL = {0: 'Parent', 1: 'Child', 2: 'Sibling', 3: 'NoneOfTheAbove', 4: 'PreviousChild'};

const STRINGS = {
  en: {
    title: 'Zigbee mesh', tree: 'Tree', radial: 'Radial', list: 'List',
    routers: 'routers', endDevices: 'end devices', maxHops: 'max hops', weak: 'weak links', noParent: 'no parent',
    noParentTitle: 'No known parent', search: 'Find a device or room…', refresh: 'Refresh', scan: 'Scan',
    scanning: 'Scanning…', scanNote: 'A Z2M scan takes a few minutes; the network keeps working meanwhile.',
    noData: 'No data yet. Press Scan to read the network map.', loading: 'Loading…',
    adminOnly: 'This card needs an admin user (it reads ZHA and MQTT data through the WebSocket API).',
    fetched: 'Data from', hops: 'Hops', link: 'Link LQI', via: 'via', unknownParent: 'unknown parent',
    connected: 'connected devices', unavailable: 'Unavailable', open: 'Open device', collapse: 'Collapse',
    expand: 'Expand', coordinator: 'Coordinator', Router: 'Router', EndDevice: 'End device', Coordinator: 'Coordinator',
    estimate: 'Router paths are estimated from the strongest links; end devices hang under their real parent.',
    error: 'Error', hop: 'hop', hopsN: 'hops', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
    battery: 'Battery', lowBatt: 'low battery', low: 'low', ok: 'OK', lastKnown: 'last known value', noValue: 'no value',
    zoomHint: 'Wheel to zoom, drag to move',
    noMatch: 'no match', searchHint: 'Enter: next match · Esc: clear', fit: 'Fit to view',
    noZha: "ZHA isn't set up in this Home Assistant.",
    noMqtt: "Zigbee2MQTT needs the MQTT integration, which isn't set up in this Home Assistant.",
    oldScan: 'Z2M scan is {d} days old',
    scanInterrupted: 'Scan interrupted: the connection to Home Assistant was lost. Press Scan again.',
  },
  sk: {
    title: 'Zigbee sieť', tree: 'Strom', radial: 'Kruh', list: 'Zoznam',
    routers: 'routerov', endDevices: 'koncových zariadení', maxHops: 'max. skokov', weak: 'slabých spojení', noParent: 'bez rodiča',
    noParentTitle: 'Bez známeho rodiča', search: 'Hľadať zariadenie alebo miestnosť…', refresh: 'Obnoviť', scan: 'Skenovať',
    scanning: 'Skenujem…', scanNote: 'Sken Z2M trvá pár minút; sieť medzitým normálne funguje.',
    noData: 'Zatiaľ žiadne dáta. Stlač Skenovať a načítam mapu siete.', loading: 'Načítavam…',
    adminOnly: 'Karta potrebuje administrátorský účet (číta dáta ZHA a MQTT cez WebSocket API).',
    fetched: 'Dáta z', hops: 'Skoky', link: 'LQI spojenia', via: 'cez', unknownParent: 'neznámy rodič',
    connected: 'pripojených zariadení', unavailable: 'Nedostupné', open: 'Otvoriť zariadenie', collapse: 'Zbaliť',
    expand: 'Rozbaliť', coordinator: 'koordinátor', Router: 'Router', EndDevice: 'Koncové zariadenie', Coordinator: 'Koordinátor',
    estimate: 'Cesty routerov sú odhadnuté podľa najsilnejších spojení; koncové zariadenia visia pod svojím skutočným rodičom.',
    error: 'Chyba', hop: 'skok', hopsN: 'skoky', hopsMany: 'skokov', zoomIn: 'Priblížiť', zoomOut: 'Oddialiť',
    battery: 'Batéria', lowBatt: 'so slabou batériou', low: 'slabá', ok: 'OK', lastKnown: 'posledná známa hodnota', noValue: 'bez hodnoty',
    zoomHint: 'Koliesko myši zoomuje, ťahaním posúvaš',
    noMatch: 'nič sa nenašlo', searchHint: 'Enter: ďalší výsledok · Esc: zmazať', fit: 'Zobraziť celé',
    noZha: 'ZHA nie je v tomto Home Assistante nastavené.',
    noMqtt: 'Zigbee2MQTT potrebuje integráciu MQTT, ktorá v tomto Home Assistante nie je nastavená.',
    oldScan: 'Sken Z2M je starý {d} dní',
    scanInterrupted: 'Sken bol prerušený: spojenie s Home Assistantom sa stratilo. Stlačte Skenovať znova.',
  },
  cs: {
    title: 'Zigbee síť', tree: 'Strom', radial: 'Kruh', list: 'Seznam',
    routers: 'routerů', endDevices: 'koncových zařízení', maxHops: 'max. skoků', weak: 'slabých spojení', noParent: 'bez rodiče',
    noParentTitle: 'Bez známého rodiče', search: 'Hledat zařízení nebo místnost…', refresh: 'Obnovit', scan: 'Skenovat',
    scanning: 'Skenuji…', scanNote: 'Sken Z2M trvá pár minut; síť mezitím normálně funguje.',
    noData: 'Zatím žádná data. Stiskni Skenovat a načtu mapu sítě.', loading: 'Načítám…',
    adminOnly: 'Karta potřebuje administrátorský účet (čte data ZHA a MQTT přes WebSocket API).',
    fetched: 'Data z', hops: 'Skoky', link: 'LQI spojení', via: 'přes', unknownParent: 'neznámý rodič',
    connected: 'připojených zařízení', unavailable: 'Nedostupné', open: 'Otevřít zařízení', collapse: 'Sbalit',
    expand: 'Rozbalit', coordinator: 'koordinátor', Router: 'Router', EndDevice: 'Koncové zařízení', Coordinator: 'Koordinátor',
    estimate: 'Cesty routerů jsou odhadnuté podle nejsilnějších spojení; koncová zařízení visí pod svým skutečným rodičem.',
    error: 'Chyba', hop: 'skok', hopsN: 'skoky', hopsMany: 'skoků', zoomIn: 'Přiblížit', zoomOut: 'Oddálit',
    battery: 'Baterie', lowBatt: 'se slabou baterií', low: 'slabá', ok: 'OK', lastKnown: 'poslední známá hodnota', noValue: 'bez hodnoty',
    zoomHint: 'Kolečko myši zoomuje, tažením posouváš',
    noMatch: 'nic nenalezeno', searchHint: 'Enter: další výsledek · Esc: smazat', fit: 'Zobrazit celé',
    noZha: 'ZHA není v tomto Home Assistantu nastavené.',
    noMqtt: 'Zigbee2MQTT potřebuje integraci MQTT, která v tomto Home Assistantu není nastavená.',
    oldScan: 'Sken Z2M je {d} dní starý',
    scanInterrupted: 'Sken byl přerušen: spojení s Home Assistantem se ztratilo. Stiskněte Skenovat znovu.',
  },
};

const hopWord = (t, n) => (n === 1 ? t.hop : n >= 2 && n <= 4 ? t.hopsN : t.hopsMany || t.hopsN);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fit = (s, max) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode or full */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } },
};

/* ---------------- tree building (see README: how the tree is built) ---------------- */
const ROUTERISH = new Set(['Coordinator', 'Router']);
function lqiClass(lqi) {
  if (lqi == null) return 'unknown';
  if (lqi >= 150) return 'good';
  if (lqi >= 90) return 'ok';
  if (lqi >= 50) return 'weak';
  return 'bad';
}
function buildTree(net) {
  const nodes = new Map(net.nodes.map((n) => [n.id, {...n, children: [], parent: null, linkLqi: null, hops: null}]));
  const root = [...nodes.values()].find((n) => n.type === 'Coordinator');
  if (!root) return null;
  const pair = new Map();
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const n of nodes.values()) {
    for (const nb of n.neighbors || []) {
      if (!nodes.has(nb.id) || !nb.lqi) continue;
      const k = key(n.id, nb.id);
      const e = pair.get(k) || {a: n.id, b: nb.id, lqis: [], rels: []};
      e.lqis.push(nb.lqi);
      e.rels.push({from: n.id, to: nb.id, rel: nb.rel});
      pair.set(k, e);
    }
  }
  const linkLqi = (a, b) => {
    const e = pair.get(key(a, b));
    return e ? Math.round(e.lqis.reduce((s, x) => s + x, 0) / e.lqis.length) : null;
  };
  const adj = new Map();
  const addAdj = (from, to, cost, q) => { if (!adj.has(from)) adj.set(from, []); adj.get(from).push({to, cost, q}); };
  for (const e of pair.values()) {
    if (!ROUTERISH.has(nodes.get(e.a).type) || !ROUTERISH.has(nodes.get(e.b).type)) continue;
    const q = linkLqi(e.a, e.b);
    // Weak links cost much more than an extra hop (LQI 33 direct ≈ 8.7, two hops at 150 + 86 ≈ 8.2).
    const cost = 1 + ((255 - q) / 80) ** 2;
    addAdj(e.a, e.b, cost, q);
    addAdj(e.b, e.a, cost, q);
  }
  const dist = new Map([[root.id, 0]]);
  const done = new Set();
  for (;;) {
    let cur = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; cur = id; }
    if (cur == null) break;
    done.add(cur);
    for (const {to, cost, q} of adj.get(cur) || []) {
      const nd = best + cost;
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        const child = nodes.get(to);
        child.parent = cur;
        child.linkLqi = q;
      }
    }
  }
  // Where the device's own routing table names its next hop to the coordinator (ZHA), draw that real
  // path instead of the LQI guess, unless it would form a loop or not reach the coordinator.
  for (const n of nodes.values()) {
    if (n === root || !n.nextHop || n.nextHop === n.parent) continue;
    const nh = nodes.get(n.nextHop);
    if (!nh || nh === n || !ROUTERISH.has(nh.type)) continue;
    let p = nh, ok = false;
    const seen = new Set([n.id]);
    while (p && !seen.has(p.id)) { if (p === root) { ok = true; break; } seen.add(p.id); p = p.parent ? nodes.get(p.parent) : null; }
    if (ok) { n.parent = nh.id; n.linkLqi = linkLqi(n.id, nh.id); }
  }
  for (const e of pair.values()) {
    for (const r of e.rels) {
      let parentId = null, childId = null;
      if (r.rel === 'Child') { parentId = r.from; childId = r.to; } else if (r.rel === 'Parent') { parentId = r.to; childId = r.from; }
      if (!parentId) continue;
      const child = nodes.get(childId), parent = nodes.get(parentId);
      if (!child || !parent || child.type !== 'EndDevice' || !ROUTERISH.has(parent.type)) continue;
      const q = linkLqi(parentId, childId);
      if (child.parent == null || (q ?? 0) > (child.linkLqi ?? 0)) { child.parent = parentId; child.linkLqi = q; }
    }
  }
  const orphans = [];
  for (const n of nodes.values()) {
    if (n === root) continue;
    const p = n.parent && nodes.get(n.parent);
    if (p) p.children.push(n); else { n.orphan = true; orphans.push(n); }
  }
  const setHops = (n, h) => { n.hops = h; n.children.forEach((c) => setHops(c, h + 1)); };
  setHops(root, 0);
  const order = {Router: 0, EndDevice: 1};
  const sortRec = (n) => {
    n.children.sort((a, b) => (order[a.type] ?? 2) - (order[b.type] ?? 2) || a.name.localeCompare(b.name));
    n.children.forEach(sortRec);
  };
  sortRec(root);
  orphans.sort((a, b) => a.name.localeCompare(b.name));
  const all = [...nodes.values()];
  return {
    root, orphans, nodes,
    stats: {
      routers: all.filter((n) => n.type === 'Router').length,
      endDevices: all.filter((n) => n.type === 'EndDevice').length,
      orphans: orphans.length,
      weak: all.filter((n) => n !== root && n.linkLqi != null && n.linkLqi < 50).length,
      maxHops: Math.max(...all.map((n) => n.hops ?? 0)),
    },
  };
}

/* ---------------- data sources ---------------- */
function deviceIndex(hass) {
  // HA device registry rows, indexed by Zigbee IEEE (ZHA connection or Z2M identifier).
  const byIeee = {};
  for (const d of Object.values(hass.devices || {})) {
    for (const [type, val] of d.connections || []) if (type === 'zigbee') byIeee[String(val).toLowerCase()] = d;
    for (const [, val] of d.identifiers || []) {
      const m = /^zigbee2mqtt_(0x[0-9a-f]{16})$/i.exec(String(val));
      if (m) byIeee[m[1].toLowerCase()] = d;
    }
  }
  return byIeee;
}
const colonIeee = (hex) => hex.replace(/^0x/, '').match(/../g).join(':');
const areaName = (hass, id) => (id && hass.areas?.[id]?.name) || null;

async function loadZha(hass) {
  const devs = await hass.callWS({type: 'zha/devices'});
  const byNwk = new Map(devs.map((d) => [Number(d.nwk), d.ieee]));
  const nextHop = (d) => {
    const r = (d.routes || []).find((x) => Number(x.dest_nwk) === 0 && x.route_status === 'Active');
    return r ? byNwk.get(Number(r.next_hop)) || null : null;
  };
  return {
    source: 'zha',
    fetched: new Date().toISOString(),
    nodes: devs.map((d) => {
      const reg = hass.devices?.[d.device_reg_id] || {};
      return {
        id: d.ieee, name: reg.name_by_user || d.user_given_name || reg.name || d.name,
        model: d.model, vendor: d.manufacturer, type: d.device_type, available: d.available,
        area: areaName(hass, reg.area_id || d.area_id), haDevice: d.device_reg_id, nextHop: nextHop(d),
        neighbors: (d.neighbors || []).map((n) => ({id: n.ieee, rel: n.relationship, lqi: Number(n.lqi)})),
      };
    }),
  };
}

function normalizeZ2m(hass, value) {
  const regs = deviceIndex(hass);
  const nodes = {};
  for (const n of value.nodes) {
    const id = colonIeee(n.ieeeAddr);
    const reg = regs[n.ieeeAddr.toLowerCase()] || {};
    const d = n.definition || {};
    nodes[n.ieeeAddr] = {
      id, name: reg.name_by_user || n.friendlyName || reg.name || n.ieeeAddr,
      model: d.model || n.modelID, vendor: d.vendor || n.manufacturerName, type: n.type,
      available: !(n.failed && n.failed.length), area: areaName(hass, reg.area_id), haDevice: reg.id || null,
      neighbors: [],
    };
  }
  // The link target is the device whose neighbor table was read; the source is the neighbor it lists.
  for (const l of value.links) {
    const owner = nodes[l.target.ieeeAddr];
    if (!owner) continue;
    owner.neighbors.push({id: colonIeee(l.source.ieeeAddr), rel: Z2M_REL[l.relationship] || String(l.relationship), lqi: l.linkquality ?? l.lqi ?? 0});
  }
  return {source: 'z2m', fetched: new Date().toISOString(), nodes: Object.values(nodes)};
}

function scanZ2m(hass, base, onTick) {
  return new Promise(async (resolve, reject) => {
    const transaction = `zmc-${Date.now().toString(36)}`;
    const started = Date.now();
    let unsub = null, timer = null, ticker = null, done = false;
    const conn = hass.connection;
    // A dropped WebSocket (HA restart, phone locked or backgrounded, network switch) loses the answer.
    const onDrop = () => finish(reject, Object.assign(new Error('interrupted'), {code: 'scan_interrupted'}));
    const finish = (fn, arg) => {
      if (done) return;
      done = true; clearTimeout(timer); clearInterval(ticker); conn.removeEventListener?.('disconnected', onDrop);
      if (unsub) { try { unsub()?.catch?.(() => {}); } catch (e) { /* socket already gone */ } }
      fn(arg);
    };
    conn.addEventListener?.('disconnected', onDrop);
    try {
      unsub = await hass.connection.subscribeMessage((msg) => {
        let p;
        try { p = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload; } catch (e) { return; }
        if (p.transaction && p.transaction !== transaction) return; // someone else's scan
        if (p.status !== 'ok') return finish(reject, new Error(p.error || 'Z2M networkmap failed'));
        finish(resolve, p.data.value);
      }, {type: 'mqtt/subscribe', topic: `${base}/bridge/response/networkmap`});
      if (done) { try { unsub()?.catch?.(() => {}); } catch (e) { /* gone */ } return; }
      await hass.callService('mqtt', 'publish', {
        topic: `${base}/bridge/request/networkmap`,
        payload: JSON.stringify({type: 'raw', routes: false, transaction}),
      });
      if (done) return;
      ticker = setInterval(() => onTick(Math.round((Date.now() - started) / 1000)), 1000);
      timer = setTimeout(() => finish(reject, new Error('Z2M networkmap timed out')), Z2M_SCAN_TIMEOUT_MS);
    } catch (e) {
      finish(reject, e);
    }
  });
}

/* ---------------- batteries ---------------- */
// Level and low flag from the device's own entities (sensor / binary_sensor with device_class battery),
// battery type from a Battery Notes entity when that integration is set up.
function batteryIndex(hass) {
  const out = new Map();
  const get = (dev) => { if (!out.has(dev)) out.set(dev, {}); return out.get(dev); };
  for (const e of Object.values(hass.entities || {})) {
    if (!e.device_id || e.hidden) continue;
    const st = hass.states?.[e.entity_id];
    if (!st) continue;
    if (e.platform === 'battery_notes') {
      if (/_battery_type$/.test(e.entity_id) && st.state && !['unknown', 'unavailable'].includes(st.state)) {
        const qty = Number(st.attributes?.battery_quantity) || 1;
        const type = st.attributes?.battery_type || st.state;
        get(e.device_id).type = qty > 1 && !/[×x]\s*\d|\d\s*[×x]/i.test(type) ? `${qty}× ${type}` : type;
      }
      continue; // Battery Notes' own "battery+" sensor repeats the device's level
    }
    if (st.attributes?.device_class !== 'battery') continue;
    const b = get(e.device_id);
    if (e.entity_id.startsWith('sensor.')) {
      const v = parseFloat(st.state);
      if (Number.isFinite(v) && b.pct == null) b.pct = Math.max(0, Math.min(100, Math.round(v)));
      else if (!Number.isFinite(v) && !b.sensor) b.sensor = e.entity_id; // unavailable now: last known value comes from history
    } else if (e.entity_id.startsWith('binary_sensor.') && (st.state === 'on' || st.state === 'off')) {
      b.lowFlag = st.state === 'on';
    }
  }
  return out;
}

// Battery Notes device library (github.com/andrew-codechimp/HA-Battery-Notes), matched with the same rules
// Battery Notes uses: manufacturer + model (with its match method), then model_id / hw_version.
const cf = (s) => (s == null || s === '' ? null : String(s).toLowerCase());
function indexLibrary(rows) {
  const by = new Map();
  for (const [man, m, mm, id, hw, type, qty] of rows) {
    const k = cf(man);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push({m: cf(m), mm, id: cf(id), hw: cf(hw), type, qty: qty || 1});
  }
  return by;
}
function matchLibrary(idx, dev) {
  const list = idx && dev && dev.manufacturer && dev.model && idx.get(cf(dev.manufacturer));
  if (!list) return null;
  const model = cf(dev.model), mid = cf(dev.model_id), hw = cf(dev.hw_version);
  let c = list.filter((x) => (x.mm === 'startswith' ? model.startsWith(x.m) : x.mm === 'endswith' ? model.endsWith(x.m)
    : x.mm === 'contains' ? model.includes(x.m) : model === x.m));
  if (mid == null && hw == null) c = c.filter((x) => x.id == null && x.hw == null);
  else {
    c = c.filter((x) => !(mid == null && x.id != null) && !(hw == null && x.hw != null)
      && !(mid != null && x.id != null && x.id !== mid) && !(hw != null && x.hw != null && x.hw !== hw));
  }
  if (c.length > 1) {
    const partial = c.filter((x) => (hw != null && x.hw === hw) || (mid != null && x.id === mid));
    if (partial.length) c = partial;
    if (c.length > 1) { const full = c.filter((x) => x.id === mid && x.hw === hw); if (full.length) c = full; }
  }
  if (!c.length || c.some((x) => x.type !== c[0].type || x.qty !== c[0].qty)) return null;
  return c[0].qty > 1 ? `${c[0].qty}× ${c[0].type}` : c[0].type;
}
let libraryPromise = null; // shared by every card on the page
function loadBatteryLibrary() {
  if (libraryPromise) return libraryPromise;
  const KEY = `${TAG}:battery-library`;
  libraryPromise = (async () => {
    try {
      const c = JSON.parse(store.get(KEY) || 'null');
      if (c && Date.now() - c.at < BATTERY_LIBRARY_TTL_MS) return indexLibrary(c.rows);
    } catch (e) { /* stale cache */ }
    for (const url of BATTERY_LIBRARY_URLS) {
      try {
        const r = await fetch(url, {cache: 'no-cache'});
        if (!r.ok) continue;
        const lib = await r.json();
        const rows = (lib.devices || []).map((x) => [x.manufacturer, x.model, x.model_match_method || null,
          x.model_id || null, x.hw_version || null, x.battery_type, x.battery_quantity || 1]);
        store.set(KEY, JSON.stringify({at: Date.now(), rows}));
        return indexLibrary(rows);
      } catch (e) { /* offline or blocked: try the next URL */ }
    }
    return null;
  })();
  return libraryPromise;
}

/* ---------------- card ---------------- */
const STYLE = `
  :host{display:block;--zmc-good:var(--success-color,#22a06b);--zmc-ok:#8bb93a;--zmc-weak:var(--warning-color,#e2a03f);
    --zmc-bad:var(--error-color,#d9534f);--zmc-unknown:var(--disabled-text-color,#a3a9b7);--zmc-coord:var(--primary-color,#3b6fd8);
    --zmc-router:var(--success-color,#1f9d74);--zmc-end:var(--secondary-text-color,#8a93a6);--zmc-hl:#ffd84d}
  ha-card{display:block;overflow:hidden;color:var(--primary-text-color);container-type:inline-size}
  /* Phone width: drop the room and hop text so device names get the space. */
  @container (max-width:480px){.list .area,.list .hoptxt,.list .btype{display:none}.list .bar{width:34px}.list .batt{min-width:58px}}
  .head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px 6px}
  .title{font-size:16px;font-weight:500;margin-right:auto}
  .seg{display:inline-flex;border:1px solid var(--divider-color);border-radius:9px;padding:2px;gap:2px}
  .seg button{border:0;background:none;color:var(--primary-text-color);padding:4px 10px;border-radius:7px;cursor:pointer;font:inherit;font-size:13px}
  .seg button.on{background:var(--primary-color);color:var(--text-primary-color,#fff)}
  .tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:4px 14px 8px}
  input[type=search]{flex:1 1 160px;min-width:120px;padding:6px 9px;border-radius:9px;border:1px solid var(--divider-color);
    background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:13px}
  .btn{border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);border-radius:9px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px;white-space:nowrap}
  .btn:disabled{opacity:.5;cursor:default}
  .stats{display:flex;flex-wrap:wrap;gap:5px;padding:0 14px 8px}
  .chip{font-size:12px;padding:1px 8px;border-radius:99px;border:1px solid var(--divider-color);color:var(--secondary-text-color);white-space:nowrap}
  .chip b{color:var(--primary-text-color);font-weight:600}
  button.chip{background:none;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
  button.chip:hover{border-color:var(--secondary-text-color)}
  button.chip.warn b{color:var(--zmc-bad)}
  button.chip.on{border-color:var(--primary-color);background:color-mix(in srgb,var(--primary-color) 14%,transparent);color:var(--primary-text-color)}
  button.chip.warn.on{border-color:var(--zmc-bad);background:color-mix(in srgb,var(--zmc-bad) 14%,transparent)}
  button.chip.on::after{content:'✕';font-size:10px;opacity:.7}
  .view{overflow:auto;border-top:1px solid var(--divider-color);position:relative;overscroll-behavior:contain}
  .view.pan svg{cursor:grab}
  .view.panning{user-select:none;-webkit-user-select:none}
  svg text{user-select:text;-webkit-user-select:text}
  svg.selone text{user-select:none;-webkit-user-select:none}
  svg.selone .selme text{user-select:text;-webkit-user-select:text}
  .view.panning svg,.view.panning svg .node{cursor:grabbing}
  .msg{padding:24px 16px;color:var(--secondary-text-color);text-align:center}
  .err{color:var(--error-color)}
  svg text{fill:var(--primary-text-color);font-size:12px}
  .link{fill:none;stroke-width:2}
  text.rl{font-size:11px;paint-order:stroke;stroke:var(--card-background-color,#fff);stroke-width:3px;stroke-linejoin:round}
  .offdot{background:color-mix(in srgb,var(--zmc-bad) 18%,transparent);box-shadow:inset 0 0 0 1.5px var(--zmc-bad)}
  .good{stroke:var(--zmc-good)}.ok{stroke:var(--zmc-ok)}.weak{stroke:var(--zmc-weak)}.bad{stroke:var(--zmc-bad)}
  .unknown{stroke:var(--zmc-unknown);stroke-dasharray:4 3}
  .bg-good{background:var(--zmc-good)}.bg-ok{background:var(--zmc-ok)}.bg-weak{background:var(--zmc-weak)}.bg-bad{background:var(--zmc-bad)}.bg-unknown{background:var(--zmc-unknown)}
  .node{cursor:pointer}
  .node rect{fill:var(--card-background-color);stroke:var(--divider-color)}
  .node.Coordinator rect{stroke:var(--zmc-coord);stroke-width:2}
  .node.Router rect{stroke:var(--zmc-router)}
  .node.off rect{fill:color-mix(in srgb,var(--zmc-bad) 13%,var(--card-background-color));stroke:var(--zmc-bad)}
  .node.hl rect{fill:var(--zmc-hl);fill-opacity:.35}
  .node.sel rect{stroke:var(--primary-color);stroke-width:2.5}
  .node.off text{fill:var(--secondary-text-color);text-decoration:line-through}
  .node .lqi{fill:var(--secondary-text-color);font-size:11px}
  .list{padding:6px 8px;font-size:14px}
  .row{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;padding:5px 6px;border-radius:8px;cursor:pointer}
  .row:hover{background:var(--secondary-background-color)}
  .row.off{background:color-mix(in srgb,var(--zmc-bad) 10%,transparent)}
  .row.off:hover{background:color-mix(in srgb,var(--zmc-bad) 16%,transparent)}
  .row.hl{background:color-mix(in srgb,var(--zmc-hl) 35%,transparent)}
  .row.sel{outline:2px solid var(--primary-color);outline-offset:-2px}
  .nm{display:flex;align-items:center;gap:6px;min-width:0}
  .nm .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .meta{display:flex;align-items:center;gap:8px;color:var(--secondary-text-color);font-size:12px;white-space:nowrap}
  .bar{width:46px;height:6px;border-radius:3px;background:var(--divider-color);overflow:hidden}
  .bar i{display:block;height:100%}
  .batt{display:inline-flex;align-items:center;gap:4px;min-width:150px;justify-content:flex-end}
  .hoptxt{min-width:62px;text-align:right}
  .lq{min-width:24px;text-align:right}
  .batt.low{color:var(--zmc-bad);font-weight:600}
  .btype{color:var(--secondary-text-color);font-weight:400}
  .batt.stale{color:var(--secondary-text-color);font-style:italic;font-weight:400}
  .batt.stale .bi{opacity:.55}
  .bi{flex:none;display:block}
  .bi .shell{fill:none;stroke:currentColor;opacity:.75}
  .f-good{fill:var(--zmc-good)}.f-weak{fill:var(--zmc-weak)}.f-bad{fill:var(--zmc-bad)}.f-unknown{fill:var(--zmc-unknown)}
  .tw{width:16px;text-align:center;color:var(--secondary-text-color);user-select:none;flex:none}
  .kids{margin-left:14px;border-left:1px dashed var(--divider-color);padding-left:6px}
  .area{color:var(--secondary-text-color);font-size:12px;white-space:nowrap}
  .badge{font-size:10px;padding:1px 5px;border-radius:4px;border:1px solid var(--divider-color);color:var(--secondary-text-color)}
  .dot{width:10px;height:10px;border-radius:50%;display:inline-block;flex:none}
  .orph{border-top:1px solid var(--divider-color);padding:6px 14px;font-size:12px;color:var(--secondary-text-color);max-height:64px;overflow:auto;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center}
  .orph[hidden]{display:none}
  .orph .on{padding:1px 7px;border-radius:10px;border:1px solid var(--divider-color);color:var(--primary-text-color);cursor:pointer}
  .orph .on.off{border-color:var(--zmc-bad);color:var(--zmc-bad)}
  .orph .on.hl{background:var(--zmc-hl)}
  .orph .on.sel{border-color:var(--primary-color);box-shadow:0 0 0 1px var(--primary-color)}
  .grp{font-size:13px;color:var(--secondary-text-color);margin:12px 6px 4px;font-weight:600}
  .info{border-top:1px solid var(--divider-color);padding:10px 14px;display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;font-size:13px}
  .info b{font-size:14px}
  .info .m{color:var(--secondary-text-color)}
  .info .acts{margin-left:auto;display:flex;gap:6px}
  .foot{padding:6px 14px 10px;color:var(--secondary-text-color);font-size:11px;display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between}
  .legend{display:flex;flex-wrap:wrap;gap:8px}
  .legend span{display:inline-flex;align-items:center;gap:4px}
  .sw{width:14px;height:3px;border-radius:2px;display:inline-block}
  .zoom{position:sticky;top:6px;float:right;margin-right:6px;display:flex;gap:4px;z-index:1}
  .qwrap{flex:1 1 160px;min-width:120px;position:relative;display:flex}
  .qwrap input{flex:1;min-width:0}
  .qn{position:absolute;right:30px;top:50%;transform:translateY(-50%);font-size:11px;color:var(--secondary-text-color);pointer-events:none}
  .node:focus{outline:none}.node:focus-visible rect{stroke:var(--primary-color);stroke-width:2.5}
  .node:focus-visible:not(:has(rect)) > circle:last-of-type{stroke:var(--primary-color);stroke-width:3}
  .row:focus{outline:none}.row:focus-visible{outline:2px solid var(--primary-color);outline-offset:-2px}
  .node.cur rect{stroke:var(--zmc-weak);stroke-width:2.5}
  .row.cur{outline:2px solid var(--zmc-weak);outline-offset:-2px}
  .dim{opacity:.2}
  .link.path{stroke-width:3.5}
  .chip.old{border-color:var(--zmc-weak);color:var(--zmc-weak)}
  .zoom button{width:28px;height:28px;border-radius:50%;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer;font-size:16px;line-height:1}
`;

class ZigbeeMeshCard extends HTMLElement {
  static getStubConfig() { return {networks: ['zha', 'z2m'], view: 'tree'}; }
  // Options in the dashboard card editor (recent Home Assistant versions; older ones show the YAML editor).
  static getConfigForm() {
    const LABELS = {
      networks: 'Networks', view: 'Default layout', title: 'Title', height: 'Height', z2m_base_topic: 'Zigbee2MQTT base topic',
      language: 'Language', battery_low: 'Low battery at (%)', battery_library: 'Look up battery types (Battery Notes library)',
      wheel_zoom: 'Mouse wheel zooms the drawing',
    };
    const HELP = {
      height: "Pixels, 'fill' (to the bottom of the window) or 'auto' (fill in a panel view, else 600 px)",
      language: 'Empty: your Home Assistant language',
      battery_library: 'Downloads the Battery Notes device library once a week when the Battery Notes integration is not set up',
      wheel_zoom: 'Turn off on a scrolling dashboard so the wheel scrolls the page',
    };
    return {
      schema: [
        {name: 'networks', selector: {select: {multiple: true, mode: 'list', options: [{value: 'zha', label: 'ZHA'}, {value: 'z2m', label: 'Zigbee2MQTT'}]}}},
        {type: 'grid', name: '', schema: [
          {name: 'view', selector: {select: {mode: 'dropdown', options: [{value: 'tree', label: 'Tree'}, {value: 'radial', label: 'Radial'}, {value: 'list', label: 'List'}]}}},
          {name: 'title', selector: {text: {}}},
          {name: 'height', selector: {text: {}}},
          {name: 'language', selector: {select: {mode: 'dropdown', options: [{value: 'en', label: 'English'}, {value: 'cs', label: 'Čeština'}, {value: 'sk', label: 'Slovenčina'}]}}},
          {name: 'z2m_base_topic', selector: {text: {}}},
          {name: 'battery_low', selector: {number: {min: 1, max: 100, mode: 'box', unit_of_measurement: '%'}}},
        ]},
        {name: 'battery_library', selector: {boolean: {}}},
        {name: 'wheel_zoom', selector: {boolean: {}}},
      ],
      computeLabel: (f) => LABELS[f.name],
      computeHelper: (f) => HELP[f.name],
    };
  }

  setConfig(config) {
    const c = {...DEFAULTS, ...(config || {})};
    if (typeof c.networks === 'string') c.networks = [c.networks];
    c.networks = (c.networks || []).filter((n) => n === 'zha' || n === 'z2m');
    if (!c.networks.length) throw new Error("networks must include 'zha' and/or 'z2m'");
    if (!VIEWS.includes(c.view)) throw new Error(`view must be one of ${VIEWS.join(', ')}`);
    if (!['auto', 'fill'].includes(c.height) && !(Number(c.height) > 0)) throw new Error("height must be a number of px, 'auto' or 'fill'");
    this._config = c;
    this._key = `${TAG}:${c.networks.join('+')}:${c.z2m_base_topic}`;
    this._view = store.get(`${this._key}:view`) || c.view;
    if (!VIEWS.includes(this._view)) this._view = c.view;
    this._net = store.get(`${this._key}:net`);
    if (!c.networks.includes(this._net)) this._net = c.networks[0];
    this._q = '';
    this._zoom = 1;
    this._collapsed = new Set();
    this._selected = null;
    this._filter = null; // see _flag: router | end | far | weak | orphan | off | low
    this._keep = null;
    this._data = {};
    this._model = {};
    this._status = {};
    if (this._built) this._renderShell();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) {
      if (!this._hasNet(this._net)) this._net = this._config.networks.find((n) => this._hasNet(n)) || this._net;
      this._renderShell();
      this._ensureData();
      if (this._config.battery_library) {
        loadBatteryLibrary().then((idx) => {
          this._lib = idx; this._libTypes = new Map();
          if (idx) { this._bAt = 0; this._render(); } // drop battery rows cached without types
        });
      }
    } else {
      this._liveTick();
    }
  }

  // Is the integration behind this network set up? (hass.config.components; unknown = assume yes)
  _hasNet(net) {
    const comps = this._hass?.config?.components;
    return !Array.isArray(comps) || comps.includes(net === 'zha' ? 'zha' : 'mqtt');
  }

  // Device availability and battery levels follow Home Assistant live: at most every 10 s, and only
  // re-render when something the card shows has changed.
  _liveScan() {
    const avail = new Map();
    let sig = '';
    for (const e of Object.values(this._hass.entities || {})) {
      if (!e.device_id) continue;
      const st = this._hass.states?.[e.entity_id];
      if (!st) continue;
      if (st.attributes?.device_class === 'battery') sig += `${e.entity_id}=${st.state};`;
      // Only the Zigbee integration's own entities tell if the device is reachable; helpers attached to the
      // device (Battery Notes and the like) stay available when it is offline.
      if (e.platform !== 'zha' && e.platform !== 'mqtt') continue;
      if (st.state !== 'unavailable') avail.set(e.device_id, true);
      else if (!avail.has(e.device_id)) avail.set(e.device_id, false);
    }
    for (const [d, up] of avail) if (!up) sig += `!${d}`;
    this._liveAvail = avail;
    return sig;
  }
  _liveTick() {
    const now = Date.now();
    if (!this._built || now - (this._liveAt || 0) < 10000) return;
    this._liveAt = now;
    const sig = this._liveScan();
    if (sig === this._liveSig) return;
    this._liveSig = sig;
    const view = this.shadowRoot.getElementById('view');
    if (view?.classList.contains('panning') || String(this.shadowRoot.getSelection?.() || '').trim()) { this._liveSig = null; return; }
    this._bAt = 0;
    this._render();
  }
  _off(n) {
    if (n.type === 'Coordinator') return false;
    const live = n.haDevice && this._liveAvail ? this._liveAvail.get(n.haDevice) : undefined;
    return live === undefined ? n.available === false : !live;
  }

  // HA sets this on cards in a panel view; 'auto' height then fills the window.
  set isPanel(v) { this._isPanel = !!v; this._fit(); }
  get isPanel() { return !!this._isPanel; }

  connectedCallback() {
    this._onResize = this._onResize || (() => this._fit());
    window.addEventListener('resize', this._onResize);
    requestAnimationFrame(() => this._fit());
  }
  disconnectedCallback() { window.removeEventListener('resize', this._onResize); this._panelSeen = undefined; }

  get _fill() {
    const h = this._config.height;
    return h === 'fill' || (h === 'auto' && (this._isPanel || this._inPanelView()));
  }

  // Newer HA wraps cards in <hui-card>, so isPanel may not reach us: look for the panel view above.
  _inPanelView() {
    if (this._panelSeen !== undefined && this.isConnected) return this._panelSeen;
    let el = this;
    for (let i = 0; el && i < 40; i++) {
      if (el.tagName === 'HUI-PANEL-VIEW') return (this._panelSeen = true);
      el = el.parentNode instanceof ShadowRoot ? el.parentNode.host : el.parentNode;
    }
    return this.isConnected ? (this._panelSeen = false) : false;
  }

  // Fixed height: cap the drawing area. Fill: stretch it to the bottom of the window.
  _fit() {
    const view = this.shadowRoot?.getElementById('view');
    if (!view || !this._config) return;
    if (!this._fill) {
      view.style.height = '';
      view.style.maxHeight = `${Number(this._config.height) || 600}px`;
      return;
    }
    const card = this.shadowRoot.querySelector('ha-card');
    const vr = view.getBoundingClientRect(), cr = card.getBoundingClientRect();
    if (!cr.width) return; // not laid out yet; connectedCallback / resize call again
    const below = cr.bottom - vr.bottom; // info bar + legend under the drawing
    const h = Math.max(280, Math.floor(window.innerHeight - (vr.top + window.scrollY) - below - 8));
    view.style.maxHeight = '';
    view.style.height = `${h}px`;
  }

  getCardSize() { const h = Number(this._config.height); return h > 0 ? Math.ceil(h / 50) + 3 : 12; }
  getGridOptions() { return {columns: 12, min_columns: 6, rows: 'auto'}; }

  get _t() {
    const lang = (this._config.language || this._hass?.locale?.language || this._hass?.language || 'en').slice(0, 2);
    return STRINGS[lang] || STRINGS.en;
  }

  /* ----- data ----- */
  _ensureData() {
    if (!this._hasNet(this._net)) {
      this._status[this._net] = {missing: true, error: this._net === 'zha' ? this._t.noZha : this._t.noMqtt};
      return this._render();
    }
    if (this._data[this._net] || this._status[this._net]?.busy) return this._render();
    if (this._net === 'zha') return this._refreshZha();
    const cached = store.get(`${this._key}:z2m-cache`);
    if (cached) {
      try { this._setData('z2m', JSON.parse(cached)); } catch (e) { /* stale cache format */ }
    }
    // A scan marker without a newer result: the page was rebuilt (app reconnect, reload) while scanning.
    const started = Number(store.get(`${this._key}:z2m-scan`));
    if (started) {
      store.del(`${this._key}:z2m-scan`);
      const fetched = Date.parse(this._data.z2m?.fetched || '') || 0;
      if (fetched < started && Date.now() - started < Z2M_SCAN_TIMEOUT_MS * 2) this._status.z2m = {error: this._t.scanInterrupted};
    }
    this._render();
  }

  _setData(net, data) {
    this._data[net] = data;
    this._model[net] = buildTree(data);
    if (net === this._net) this._center = true;
  }

  async _refreshZha() {
    this._status.zha = {busy: true};
    this._render();
    try {
      this._setData('zha', await loadZha(this._hass));
      this._status.zha = {};
    } catch (e) {
      this._status.zha = e?.code === 'unknown_command' ? {missing: true, error: this._t.noZha} : {error: this._wsError(e)};
    }
    this._render();
  }

  async _scanZ2m() {
    this._status.z2m = {busy: true, secs: 0};
    store.set(`${this._key}:z2m-scan`, String(Date.now()));
    this._render();
    try {
      const value = await scanZ2m(this._hass, this._config.z2m_base_topic, (secs) => {
        this._status.z2m.secs = secs;
        const el = this.shadowRoot.querySelector('.scanning');
        if (el) el.textContent = `${this._t.scanning} ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      });
      const data = normalizeZ2m(this._hass, value);
      this._setData('z2m', data);
      store.set(`${this._key}:z2m-cache`, JSON.stringify(data));
      this._status.z2m = {};
    } catch (e) {
      this._status.z2m = {error: e?.code === 'scan_interrupted' ? this._t.scanInterrupted : this._wsError(e)};
    }
    store.del(`${this._key}:z2m-scan`);
    this._render();
  }

  _wsError(e) {
    const code = e?.code || '';
    if (code === 'unauthorized' || /unauthori[sz]ed|admin/i.test(e?.message || '')) return this._t.adminOnly;
    return `${this._t.error}: ${e?.message || code || e}`;
  }

  /* ----- shell ----- */
  _renderShell() {
    if (!this._hass || !this._config) return;
    if (!this.shadowRoot) this.attachShadow({mode: 'open'});
    const t = this._t, c = this._config;
    this._built = true;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <ha-card>
        <div class="head">
          <div class="title">${esc(c.title || t.title)}</div>
          ${c.networks.length > 1 ? `<div class="seg" id="netSeg">${c.networks.map((n) => `<button data-net="${n}">${n === 'zha' ? 'ZHA' : 'Z2M'}</button>`).join('')}</div>` : ''}
          <div class="seg" id="viewSeg">${VIEWS.map((v) => `<button data-view="${v}">${t[v]}</button>`).join('')}</div>
        </div>
        <div class="tools">
          <div class="qwrap"><input type="search" id="q" placeholder="${esc(t.search)}" title="${esc(t.searchHint)}"><span class="qn" id="qn"></span></div>
          <button class="btn" id="refresh"></button>
        </div>
        <div class="stats" id="stats"></div>
        <div class="view" id="view"></div>
        <div class="orph" id="orph"></div>
        <div id="info"></div>
        <div class="foot"><div class="legend">
          <span>LQI</span><span><i class="sw bg-good"></i>≥150</span><span><i class="sw bg-ok"></i>90–149</span>
          <span><i class="sw bg-weak"></i>50–89</span><span><i class="sw bg-bad"></i>&lt;50</span>
          <span><i class="dot" style="background:var(--zmc-coord)"></i>${t.Coordinator}</span>
          <span><i class="dot" style="background:var(--zmc-router)"></i>${t.Router}</span>
          <span><i class="dot" style="background:var(--zmc-end);width:7px;height:7px"></i>${t.EndDevice}</span>
          <span><i class="dot offdot"></i>${t.unavailable}</span>
        </div><div id="fetched"></div></div>
      </ha-card>`;
    const root = this.shadowRoot;
    root.getElementById('viewSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this._view = b.dataset.view; store.set(`${this._key}:view`, this._view); this._zoom = 1; this._center = true; this._render();
    });
    root.getElementById('netSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this._net = b.dataset.net; store.set(`${this._key}:net`, this._net);
      this._collapsed.clear(); this._selected = null; this._zoom = 1; this._center = true; this._ensureData();
    });
    const q = root.getElementById('q');
    q.addEventListener('input', (e) => { this._q = e.target.value.trim().toLowerCase(); this._mi = 0; this._jump = true; this._render(); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this._q) { e.preventDefault(); this._mi = (this._mi || 0) + (e.shiftKey ? -1 : 1); this._jump = true; this._render(); }
      if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ''; this._q = ''; this._render(); }
    });
    root.querySelector('ha-card').addEventListener('keydown', (e) => this._onKey(e));
    root.getElementById('refresh').addEventListener('click', () => (this._net === 'zha' ? this._refreshZha() : this._scanZ2m()));
    const view = root.getElementById('view');
    view.addEventListener('click', (e) => this._onViewClick(e));
    view.addEventListener('wheel', (e) => this._onWheel(e), {passive: false});
    view.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    root.getElementById('stats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]'); if (!b) return;
      this._filter = this._filter === b.dataset.filter ? null : b.dataset.filter;
      this._render();
    });
    root.getElementById('info').addEventListener('click', (e) => this._onInfoClick(e));
    root.getElementById('orph').addEventListener('click', (e) => {
      const el = e.target.closest('[data-id]'); if (!el) return;
      this._selected = this._selected === el.dataset.id ? null : el.dataset.id; this._render();
    });
  }

  /* ----- interaction ----- */
  _onViewClick(e) {
    if (this._noClick) return; // the press was a drag
    if (String(this.shadowRoot.getSelection?.() || window.getSelection() || '').trim()) return; // finished selecting text
    const z = e.target.closest('[data-zoom]');
    if (z) return z.dataset.zoom === 'fit' ? this._fitView() : this._zoomAt(z.dataset.zoom === 'in' ? 1.25 : 0.8);
    const tw = e.target.closest('.tw');
    const el = e.target.closest('[data-id]');
    if (!el) { if (this._selected && e.target.closest('svg')) { this._selected = null; this._render(); } return; }
    const id = el.dataset.id;
    if (tw) return this._toggle(id);
    this._selected = this._selected === id ? null : id;
    this._render();
  }

  // Esc clears the selection, then the search, then the filter. Enter / Space select the focused device,
  // arrow keys fold its branch.
  _onKey(e) {
    if (e.key === 'Escape') {
      if (this._selected) this._selected = null;
      else if (this._q) { this.shadowRoot.getElementById('q').value = ''; this._q = ''; }
      else if (this._filter) this._filter = null;
      else return;
      e.preventDefault();
      return this._render();
    }
    const el = e.target.closest?.('[data-id]');
    if (!el || e.target !== el) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this._selected = this._selected === el.dataset.id ? null : el.dataset.id;
      this._render();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const n = this._model[this._net]?.nodes.get(el.dataset.id);
      if (!n || !n.children.length || (e.key === 'ArrowLeft') === this._collapsed.has(n.id)) return;
      e.preventDefault();
      this._toggle(n.id);
    }
  }

  // Zoom so the whole drawing fits the visible area, then centre it.
  _fitView() {
    const view = this.shadowRoot.getElementById('view');
    const svg = view?.querySelector('svg.zsvg');
    if (!svg) return;
    const vh = this._fill ? view.clientHeight : Number(this._config.height) || 600;
    const z = Math.min(1.5, Math.max(ZOOM_MIN, Math.min((view.clientWidth - 16) / svg.dataset.bw, (vh - 16) / svg.dataset.bh)));
    this._zoom = z;
    svg.setAttribute('width', Math.round(svg.dataset.bw * z));
    svg.setAttribute('height', Math.round(svg.dataset.bh * z));
    view.scrollLeft = Math.max(0, (view.scrollWidth - view.clientWidth) / 2);
    view.scrollTop = Math.max(0, (svg.getBoundingClientRect().height - view.clientHeight) / 2);
  }

  // Scroll the drawing so el sits in the middle of the visible area (left edge kept for the tree's root).
  _scrollTo(el, smooth = true, keepLeft = false) {
    const view = this.shadowRoot.getElementById('view');
    const v = view.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (!v.height || !b.height) return false;
    const left = keepLeft ? 0 : view.scrollLeft + (b.left + b.width / 2) - (v.left + v.width / 2);
    const top = view.scrollTop + (b.top + b.height / 2) - (v.top + v.height / 2);
    view.scrollTo({left: Math.max(0, left), top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto'});
    return true;
  }

  _onInfoClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'toggle') this._toggle(this._selected);
    if (b.dataset.act === 'open') {
      history.pushState(null, '', `/config/devices/device/${b.dataset.dev}`);
      window.dispatchEvent(new CustomEvent('location-changed'));
    }
  }

  _onWheel(e) {
    if (!this._config.wheel_zoom || this._view === 'list' || e.shiftKey) return;
    if (!this.shadowRoot.querySelector('#view svg.zsvg')) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    // ctrlKey = trackpad pinch, which sends small deltas
    this._zoomAt(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }

  // Zoom by factor f, keeping the point under (cx, cy) in place; no re-render.
  _zoomAt(f, cx, cy) {
    const view = this.shadowRoot.getElementById('view');
    const svg = view.querySelector('svg.zsvg');
    if (!svg) return;
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this._zoom * f));
    if (nz === this._zoom) return;
    if (cx == null) { const vr = view.getBoundingClientRect(); cx = vr.left + vr.width / 2; cy = vr.top + vr.height / 2; }
    const r0 = svg.getBoundingClientRect();
    const fx = (cx - r0.left) / r0.width, fy = (cy - r0.top) / r0.height;
    this._zoom = nz;
    svg.setAttribute('width', Math.round(svg.dataset.bw * nz));
    svg.setAttribute('height', Math.round(svg.dataset.bh * nz));
    const r1 = svg.getBoundingClientRect();
    view.scrollLeft += r1.left + fx * r1.width - cx;
    view.scrollTop += r1.top + fy * r1.height - cy;
  }

  // Mouse drag pans the drawing (touch keeps native scrolling).
  _onPointerDown(e) {
    // A text selection in an SVG runs on into the labels of other devices: keep it inside the device it starts on.
    const svg = e.target.closest?.('svg');
    if (svg) {
      svg.querySelectorAll('.selme').forEach((g) => g.classList.remove('selme'));
      const g = e.target.closest('[data-id]');
      svg.classList.toggle('selone', !!g);
      g?.classList.add('selme');
    }
    if (e.pointerType !== 'mouse' || e.button !== 0 || this._view === 'list' || !this._config.wheel_zoom) return;
    if (e.target.closest('.zoom') || !e.target.closest('svg')) return;
    if (e.target.closest('.node, text')) return; // drag on a device or label selects text
    const view = this.shadowRoot.getElementById('view');
    const s = {x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop, moved: false};
    const move = (ev) => {
      const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
      if (!s.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      s.moved = true;
      view.classList.add('panning');
      view.scrollLeft = s.l - dx;
      view.scrollTop = s.t - dy;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      view.classList.remove('panning');
      if (s.moved) { this._noClick = true; setTimeout(() => { this._noClick = false; }, 0); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault(); // no text selection while dragging
  }

  _toggle(id) {
    this._collapsed.has(id) ? this._collapsed.delete(id) : this._collapsed.add(id);
    this._render();
  }

  _matches(n) { return !!this._q && [n.name, n.area, n.model, this._batt(n)?.type].some((v) => v && v.toLowerCase().includes(this._q)); }
  _subtreeMatch(n) { return this._matches(n) || n.children.some((c) => this._subtreeMatch(c)); }
  _isCollapsed(n) {
    return this._collapsed.has(n.id) && !(this._q && n.children.some((c) => this._subtreeMatch(c)))
      && !(this._keep && n.children.some((c) => this._keep.has(c.id)));
  }
  _shown(n) { return this._keep ? n.children.filter((c) => this._keep.has(c.id)) : n.children; }
  _kids(n) { return this._isCollapsed(n) ? [] : this._shown(n); }
  _flag(n, f = this._filter) {
    switch (f) {
      case 'router': return n.type === 'Router';
      case 'end': return n.type === 'EndDevice';
      case 'far': return n.type !== 'Coordinator' && n.hops === this._maxHops;
      case 'weak': return n.type !== 'Coordinator' && n.linkLqi != null && n.linkLqi < 50;
      case 'orphan': return !!n.orphan;
      case 'off': return this._off(n);
      case 'low': return !!this._batt(n)?.low;
      default: return false;
    }
  }
  // Filters where the matching devices get the yellow highlight (the others show only matches anyway).
  _hlFlag(n) { return ['far', 'weak', 'low'].includes(this._filter) && this._flag(n); }

  // With a filter on, keep only flagged devices and the path from the coordinator to them.
  _computeKeep(model) {
    this._keep = null;
    if (!this._filter) return;
    const keep = new Set();
    const walk = (n) => { let k = this._flag(n); for (const c of n.children) if (walk(c)) k = true; if (k) keep.add(n.id); return k; };
    walk(model.root);
    model.orphans.forEach((n) => walk(n));
    if (!keep.size) { this._filter = null; return; }
    keep.add(model.root.id);
    this._keep = keep;
  }

  _batteries() {
    const now = Date.now();
    if (!this._bIdx || now - this._bAt > 20000) {
      this._bIdx = batteryIndex(this._hass); this._bAt = now; this._bMemo = new Map();
      this._fetchLastKnown([...this._bIdx.values()].map((b) => b.sensor).filter(Boolean));
    }
    return this._bIdx;
  }
  _batt(n) {
    if (!n.haDevice) return null;
    this._batteries();
    if (this._bMemo.has(n.haDevice)) return this._bMemo.get(n.haDevice);
    const b = this._bIdx.get(n.haDevice);
    let out = null;
    if (b && (b.pct != null || b.lowFlag != null || b.type || b.sensor)) {
      let type = b.type;
      if (!type && this._lib) {
        if (!this._libTypes.has(n.haDevice)) this._libTypes.set(n.haDevice, matchLibrary(this._lib, this._hass.devices?.[n.haDevice]));
        type = this._libTypes.get(n.haDevice);
      }
      const last = b.pct == null && b.sensor ? this._lastKnown?.get(b.sensor) : null;
      const pct = b.pct ?? last?.pct ?? null;
      const low = (pct != null && pct <= Number(this._config.battery_low)) || b.lowFlag === true;
      out = {pct, lowFlag: b.lowFlag, type, low, stale: last ? last.when : (b.pct == null && b.sensor ? 'none' : null)};
    }
    this._bMemo.set(n.haDevice, out);
    return out;
  }
  // Last numeric battery level (30 days back) for battery sensors that are unavailable right now.
  async _fetchLastKnown(ids) {
    this._lastKnown = this._lastKnown || new Map();
    this._lkAsked = this._lkAsked || new Set();
    const todo = ids.filter((id) => !this._lkAsked.has(id));
    if (!todo.length) return;
    todo.forEach((id) => this._lkAsked.add(id));
    try {
      const res = await this._hass.callWS({
        type: 'history/history_during_period', entity_ids: todo,
        start_time: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
        minimal_response: true, no_attributes: true, significant_changes_only: false, include_start_time_state: true,
      });
      let found = false;
      for (const id of todo) {
        const rows = res?.[id] || [];
        for (let i = rows.length - 1; i >= 0; i--) {
          const v = parseFloat(rows[i].s ?? rows[i].state);
          if (!Number.isFinite(v)) continue;
          const ts = rows[i].lu ?? rows[i].lc;
          const when = ts != null ? ts * 1000 : Date.parse(rows[i].last_updated || rows[i].last_changed);
          this._lastKnown.set(id, {pct: Math.max(0, Math.min(100, Math.round(v))), when});
          found = true;
          break;
        }
      }
      if (found) { this._bAt = 0; this._render(); }
    } catch (e) { /* no history access: show the type only */ }
  }

  _battHtml(b, withType = true) {
    if (!b) return '';
    const t = this._t;
    const cls = b.stale === 'none' ? 'unknown' : b.low ? 'bad' : b.pct == null ? 'good' : b.pct <= 50 ? 'weak' : 'good';
    const w = b.stale === 'none' ? 0 : b.pct == null ? (b.low ? 2.5 : 11) : Math.max(1.5, (11 * b.pct) / 100);
    const icon = `<svg class="bi" width="17" height="9" viewBox="0 0 17 9"><rect class="shell" x=".5" y=".5" width="14" height="8" rx="1.8"/>
      <rect x="15" y="2.8" width="1.6" height="3.4" rx=".6" fill="currentColor" opacity=".75"/>
      <rect class="f-${cls}" x="2" y="2" width="${w.toFixed(1)}" height="5" rx=".8"/></svg>`;
    const val = b.pct != null ? `${b.pct}%` : b.stale === 'none' ? '–' : b.low ? t.low : t.ok;
    let title = t.battery + (b.type ? ': ' + b.type : '');
    if (b.stale === 'none') title += ` (${t.noValue})`;
    else if (b.stale) title += ` (${t.lastKnown}, ${new Date(b.stale).toLocaleString(this._hass.locale?.language)})`;
    return `<span class="batt ${b.low ? 'low' : ''} ${b.stale ? 'stale' : ''}" title="${esc(title)}">${icon}${val}${withType && b.type ? `<span class="btype">· ${esc(b.type)}</span>` : ''}</span>`;
  }
  _count(n) { return n.children.reduce((s, c) => s + 1 + this._count(c), 0); }
  _color(n) { return n.type === 'Coordinator' ? 'var(--zmc-coord)' : n.type === 'Router' ? 'var(--zmc-router)' : 'var(--zmc-end)'; }
  _cls(n) { return `node ${n.type} ${this._matches(n) || this._hlFlag(n) ? 'hl' : ''} ${this._off(n) ? 'off' : ''} ${this._selected === n.id ? 'sel' : ''} ${this._path && !this._path.has(n.id) ? 'dim' : ''}`; }

  /* ----- render ----- */
  _render() {
    if (!this._built) return;
    const root = this.shadowRoot, t = this._t;
    root.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === this._view));
    root.querySelectorAll('#netSeg button').forEach((b) => b.classList.toggle('on', b.dataset.net === this._net));
    const st = this._status[this._net] || {};
    const btn = root.getElementById('refresh');
    btn.disabled = !!st.busy || !!st.missing;
    btn.className = `btn ${st.busy ? 'scanning' : ''}`;
    btn.textContent = st.busy ? (this._net === 'z2m' ? `${t.scanning} 0:${String(st.secs || 0).padStart(2, '0')}` : t.loading) : this._net === 'zha' ? t.refresh : t.scan;
    btn.title = this._net === 'z2m' ? t.scanNote : '';
    const model = this._model[this._net];
    const view = root.getElementById('view');
    const data = this._data[this._net];
    root.getElementById('fetched').textContent = data ? `${t.fetched} ${new Date(data.fetched).toLocaleString(this._hass.locale?.language)}` : '';
    if (!model) {
      root.getElementById('stats').innerHTML = '';
      root.getElementById('info').innerHTML = '';
      root.getElementById('qn').textContent = '';
      view.innerHTML = `<div class="msg ${st.error ? 'err' : ''}">${esc(st.error || (st.busy ? (this._net === 'z2m' ? t.scanNote : t.loading) : t.noData))}</div>`;
      return;
    }
    const s = model.stats;
    const all = [...model.nodes.values()];
    if (!this._liveAvail) this._liveSig = this._liveScan();
    // Selected device: its path to the coordinator and its own links stay bright, the rest is dimmed.
    this._path = null;
    const sel = this._selected && model.nodes.get(this._selected);
    if (sel && this._view !== 'list') {
      const path = new Set([sel.id, ...sel.children.map((c) => c.id)]);
      for (let p = sel; p && p.parent; p = model.nodes.get(p.parent)) path.add(p.parent);
      this._path = path;
    }
    const ageDays = this._net === 'z2m' && data ? Math.floor((Date.now() - Date.parse(data.fetched)) / 86400000) : 0;
    this._maxHops = s.maxHops;
    const count = (f) => all.filter((n) => this._flag(n, f)).length;
    this._computeKeep(model);
    // Every chip is a filter toggle: show only those devices plus the path from the coordinator to them.
    const fchip = (f, n, label, warn = false) => (n || this._filter === f
      ? `<button class="chip ${warn ? 'warn' : ''} ${this._filter === f ? 'on' : ''}" data-filter="${f}"><b>${n}</b> ${label}</button>` : '');
    root.getElementById('stats').innerHTML = `${fchip('router', s.routers, t.routers)}${fchip('end', s.endDevices, t.endDevices)}
      ${s.maxHops ? fchip('far', s.maxHops, t.maxHops) : ''}${fchip('weak', s.weak, t.weak)}${fchip('orphan', s.orphans, t.noParent)}
      ${fchip('off', count('off'), t.unavailable.toLowerCase(), true)}${fchip('low', count('low'), t.lowBatt, true)}
      ${ageDays >= 7 ? `<span class="chip old" title="${esc(t.scanNote)}">${esc(t.oldScan.replace('{d}', ageDays))}</span>` : ''}
      ${st.error ? `<span class="chip err">${esc(st.error)}</span>` : ''}`;
    const scroll = [view.scrollLeft, view.scrollTop];
    const html = this._view === 'tree' ? this._renderTree(model) : this._view === 'radial' ? this._renderRadial(model) : this._renderList(model);
    const zoom = this._view === 'list' ? '' : `<div class="zoom" title="${this._config.wheel_zoom ? t.zoomHint : ''}"><button data-zoom="fit" title="${t.fit}">⤢</button><button data-zoom="out" title="${t.zoomOut}">−</button><button data-zoom="in" title="${t.zoomIn}">+</button></div>`;
    view.classList.toggle('pan', this._view !== 'list' && !!this._config.wheel_zoom);
    const focused = root.activeElement?.closest?.('[data-id]')?.dataset.id;
    view.innerHTML = zoom + html;
    [view.scrollLeft, view.scrollTop] = scroll;
    this._renderOrphans(model);
    this._renderInfo(model);
    this._fit();
    const byId = (id) => view.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (focused) byId(focused)?.focus({preventScroll: true});
    // Open with the coordinator in view (a big tree is taller than the card).
    if (this._center) {
      const rootEl = byId(model.root.id);
      if (this._view === 'list') { view.scrollTop = 0; this._center = false; }
      else if (rootEl && this._scrollTo(rootEl, false, this._view === 'tree')) this._center = false;
    }
    // Search: count the matches, mark the current one, Enter steps through them.
    const qn = root.getElementById('qn');
    const hits = this._q ? [...view.querySelectorAll('[data-id]')].filter((el) => { const n = model.nodes.get(el.dataset.id); return n && this._matches(n); }) : [];
    if (hits.length) {
      this._mi = ((this._mi || 0) % hits.length + hits.length) % hits.length;
      hits[this._mi].classList.add('cur');
      if (this._jump) this._scrollTo(hits[this._mi]);
    }
    this._jump = false;
    qn.textContent = !this._q ? '' : hits.length ? `${this._mi + 1}/${hits.length}` : t.noMatch;
  }

  _linkCls(p, c) { return !this._path ? '' : this._path.has(p.id) && this._path.has(c.id) ? 'path' : 'dim'; }
  _orphans(model) { return this._keep ? model.orphans.filter((n) => this._keep.has(n.id)) : model.orphans; }

  _renderInfo(model) {
    const t = this._t, el = this.shadowRoot.getElementById('info');
    const n = this._selected && model.nodes.get(this._selected);
    if (!n) { el.innerHTML = ''; return; }
    const parent = n.parent && model.nodes.get(n.parent);
    el.innerHTML = `<div class="info">
      <i class="dot" style="background:${this._color(n)}"></i><b>${esc(n.name)}</b>
      <span class="m">${esc([n.vendor, n.model].filter(Boolean).join(' · '))}</span>
      <span>${t[n.type] || esc(n.type)}${n.area ? ' · ' + esc(n.area) : ''}</span>
      ${n.type !== 'Coordinator' ? `<span>${t.hops}: ${n.hops ?? '?'} · ${t.link}: ${n.linkLqi ?? '?'}</span>
        <span class="m">${t.via} ${parent ? esc(parent.name) : t.unknownParent}</span>` : ''}
      ${this._batt(n) ? this._battHtml(this._batt(n)) : ''}
      ${n.children.length ? `<span class="m">${n.children.length} ${t.connected}</span>` : ''}
      ${this._off(n) ? `<span class="err">${t.unavailable}</span>` : ''}
      <span class="acts">
        ${n.children.length && this._view !== 'list' ? `<button class="btn" data-act="toggle">${this._collapsed.has(n.id) ? t.expand : t.collapse}</button>` : ''}
        ${n.haDevice ? `<button class="btn" data-act="open" data-dev="${esc(n.haDevice)}">${t.open}</button>` : ''}
      </span></div>`;
  }

  // Text width in px for the card's font (one shared canvas).
  _tw(s, px) {
    if (!this._mctx) this._mctx = document.createElement('canvas').getContext('2d');
    const font = `${px}px ${getComputedStyle(this).fontFamily || 'sans-serif'}`;
    if (this._mctx.font !== font) this._mctx.font = font;
    return this._mctx.measureText(s).width;
  }
  _fitPx(s, max, px) {
    if (this._tw(s, px) <= max) return s;
    while (s.length > 4 && this._tw(s + '…', px) > max) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }

  _renderTree(model) {
    const t = this._t, Z = this._zoom;
    const ROW = 30, H = 24, PAD = 12, TEXT_X = 22, LQI_W = 34;
    const moreOf = (n) => (this._isCollapsed(n) && n.children.length ? ` +${this._count(n)}` : '');
    // Boxes as wide as the longest name (within limits), so similar names stay distinguishable.
    const widest = Math.max(...[...model.nodes.values()].map((n) => this._tw(n.name + moreOf(n), 12)));
    const W = Math.round(Math.min(320, Math.max(205, widest + TEXT_X + LQI_W + 8))), COL = W + 40;
    let slot = 0;
    const pos = new Map();
    const place = (n, depth) => {
      const kids = this._kids(n);
      kids.forEach((c) => place(c, depth + 1));
      const y = kids.length ? (pos.get(kids[0].id).y + pos.get(kids[kids.length - 1].id).y) / 2 : slot++ * ROW;
      pos.set(n.id, {x: depth * COL, y});
    };
    place(model.root, 0);
    const orphanTop = slot * ROW + ROW;
    const orphans = this._orphans(model);
    orphans.forEach((n, i) => pos.set(n.id, {x: COL, y: orphanTop + ROW + i * ROW}));
    const ps = [...pos.values()];
    const w = Math.max(...ps.map((p) => p.x)) + W + PAD * 2;
    const h = Math.max(...ps.map((p) => p.y)) + H + PAD * 2;
    let links = '', boxes = '';
    const box = (n) => {
      const p = pos.get(n.id);
      const more = moreOf(n);
      return `<g class="${this._cls(n)}" data-id="${esc(n.id)}" transform="translate(${p.x},${p.y})" tabindex="0" role="button" aria-label="${esc(n.name)}">
        <rect width="${W}" height="${H}" rx="7"/>
        <circle cx="12" cy="${H / 2}" r="${n.type === 'EndDevice' ? 3.5 : 5}" fill="${this._color(n)}"/>
        <text x="${TEXT_X}" y="${H / 2 + 4}">${esc(this._fitPx(n.name, W - TEXT_X - LQI_W - this._tw(more, 12), 12) + more)}</text>
        ${n.linkLqi != null ? `<text class="lqi" x="${W - 6}" y="${H / 2 + 4}" text-anchor="end">${n.linkLqi}</text>` : ''}
        <title>${esc(n.name)}</title></g>`;
    };
    const walk = (n) => {
      const p = pos.get(n.id);
      for (const c of this._kids(n)) {
        const q = pos.get(c.id);
        const x1 = p.x + W, y1 = p.y + H / 2, x2 = q.x, y2 = q.y + H / 2, mx = (x1 + x2) / 2;
        links += `<path class="link ${lqiClass(c.linkLqi)} ${this._linkCls(n, c)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`;
        walk(c);
      }
      boxes += box(n);
    };
    walk(model.root);
    let extra = '';
    if (orphans.length) {
      extra = `<text x="${COL}" y="${orphanTop + ROW - 8}" style="fill:var(--secondary-text-color);font-weight:600">${t.noParentTitle} (${orphans.length})</text>`;
      orphans.forEach((n) => (boxes += box(n)));
    }
    return `<svg class="zsvg" data-bw="${w}" data-bh="${h}" width="${Math.round(w * Z)}" height="${Math.round(h * Z)}" viewBox="${-PAD} ${-PAD} ${w} ${h}">${links}${extra}${boxes}</svg>`;
  }

  _renderRadial(model) {
    const t = this._t, MAXC = 26;
    const tw = (s) => this._tw(s, 11);
    const fitPx = (s, max) => this._fitPx(s, max, 11);
    const leaves = (n) => { const k = this._kids(n); return k.length ? k.reduce((s, c) => s + leaves(c), 0) : 1; };
    const depthOf = (n) => { const k = this._kids(n); return k.length ? 1 + Math.max(...k.map(depthOf)) : 0; };
    const maxDepth = depthOf(model.root);
    const pos = new Map();
    const place = (n, a0, a1, depth) => {
      pos.set(n.id, {a: (a0 + a1) / 2, d: depth});
      const total = leaves(n);
      let cur = a0;
      for (const c of this._kids(n)) { const span = ((a1 - a0) * leaves(c)) / total; place(c, cur, cur + span, depth + 1); cur += span; }
    };
    place(model.root, 0, Math.PI * 2, 0);
    // Labels point outwards, so a label on an inner ring must end before the next ring. Each ring gap is
    // sized for the widest label just inside it (measured, at most INNER px); only wider names are shortened.
    // Ring 1 is made large enough that neighbouring labels near the coordinator do not touch.
    const INNER = 150, OUTER = 180, PADL = 26;
    const moreTxt = (n) => (this._isCollapsed(n) && n.children.length ? ` +${this._count(n)}` : '');
    const labelOf = (n) => fit(n.name, MAXC) + moreTxt(n);
    const need = new Array(maxDepth + 1).fill(0);
    for (const n of model.nodes.values()) {
      const p = pos.get(n.id);
      if (p && p.d > 0) need[p.d] = Math.max(need[p.d], Math.min(p.d < maxDepth ? INNER : OUTER, tw(labelOf(n))));
    }
    const ringR = [0];
    for (let d = 1; d <= maxDepth; d++) {
      ringR[d] = d === 1 ? Math.max(100, Math.round((16 * leaves(model.root)) / (2 * Math.PI)))
        : ringR[d - 1] + Math.max(70, Math.round(need[d - 1] + PADL));
    }
    const room = (d) => (d < maxDepth ? ringR[d + 1] - ringR[d] - PADL : OUTER);
    for (const p of pos.values()) p.r = ringR[p.d];
    const R = ringR[maxDepth] + Math.round(need[maxDepth]) + 30;
    const xy = (p) => [Math.cos(p.a - Math.PI / 2) * p.r, Math.sin(p.a - Math.PI / 2) * p.r];
    let rings = '', links = '', dots = '';
    for (let i = 1; i <= maxDepth; i++) {
      rings += `<circle r="${ringR[i]}" fill="none" stroke="var(--divider-color)" stroke-dasharray="3 5"/>
        <text x="4" y="${-ringR[i] - 4}" style="fill:var(--secondary-text-color);font-size:11px">${i} ${hopWord(t, i)}</text>`;
    }
    const walk = (n) => {
      const p = pos.get(n.id);
      const [x1, y1] = xy(p);
      for (const c of this._kids(n)) {
        const q = pos.get(c.id);
        const [x2, y2] = xy(q);
        const [mx, my] = xy({a: q.a, r: p.r});
        links += `<path class="link ${lqiClass(c.linkLqi)} ${this._linkCls(n, c)}" d="M${x1},${y1} Q${mx},${my} ${x2},${y2}"><title>${esc(c.name)} · LQI ${c.linkLqi ?? '?'}</title></path>`;
        walk(c);
      }
      const r = n.type === 'Coordinator' ? 11 : n.type === 'Router' ? 7 : 4.5;
      const deg = (p.a * 180) / Math.PI - 90;
      const flip = deg > 90 && deg < 270;
      const more = moreTxt(n);
      const label = n.type === 'Coordinator' ? '' : `<text transform="rotate(${flip ? deg + 180 : deg})" x="${flip ? -(p.r + 10) : p.r + 10}" y="4"
        text-anchor="${flip ? 'end' : 'start'}" class="rl">${esc(fitPx(fit(n.name, MAXC), Math.max(50, room(p.d) - tw(more))) + more)}</text>`;
      const hl = this._matches(n) || this._selected === n.id || this._hlFlag(n);
      dots += `<g class="${this._cls(n)}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.name)}">
        ${hl ? `<circle cx="${x1}" cy="${y1}" r="${r + 6}" fill="${this._selected === n.id ? 'var(--primary-color)' : 'var(--zmc-hl)'}" opacity=".45"/>` : ''}
        ${this._off(n) ? `<circle cx="${x1}" cy="${y1}" r="${r + 4}" fill="var(--zmc-bad)" fill-opacity=".18" stroke="var(--zmc-bad)" stroke-width="1.5"/>` : ''}
        <circle cx="${x1}" cy="${y1}" r="${r}" fill="${this._color(n)}" stroke="var(--card-background-color)" stroke-width="2"/>${label}
        <title>${esc(n.name)}</title></g>`;
    };
    walk(model.root);
    const size = R * 2;
    const base = Math.min(size, 900);
    const px = Math.round(base * this._zoom);
    return `<svg class="zsvg" data-bw="${base}" data-bh="${base}" width="${px}" height="${px}" viewBox="${-R} ${-R} ${size} ${size}" style="display:block;margin:auto">${rings}${links}${dots}</svg>`;
  }

  // The radial layout has no room for devices without a parent: list them in a fixed strip under the drawing.
  _renderOrphans(model) {
    const el = this.shadowRoot.getElementById('orph');
    const orphans = this._view === 'radial' ? this._orphans(model) : [];
    el.hidden = !orphans.length;
    el.innerHTML = orphans.length ? `<b>${this._t.noParentTitle} (${orphans.length}):</b> ${orphans.map((n) =>
      `<span class="on ${this._selected === n.id ? 'sel' : ''} ${this._matches(n) ? 'hl' : ''} ${this._off(n) ? 'off' : ''}" data-id="${esc(n.id)}" tabindex="0" role="button">${esc(n.name)}</span>`).join('')}` : '';
  }

  _renderList(model) {
    const t = this._t;
    const row = (n) => {
      const shown = this._shown(n);
      const kids = shown.length;
      const open = !this._isCollapsed(n);
      const pct = n.linkLqi != null ? Math.round((n.linkLqi / 255) * 100) : 0;
      return `<div class="row ${this._matches(n) ? 'hl' : ''} ${this._off(n) ? 'off' : ''} ${this._selected === n.id ? 'sel' : ''}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.name)}">
          <div class="nm"><span class="tw">${kids ? (open ? '▾' : '▸') : ''}</span>
            <i class="dot" style="background:${this._color(n)}${n.type === 'EndDevice' ? ';width:7px;height:7px' : ''}"></i>
            <span class="t" ${this._off(n) ? 'style="text-decoration:line-through;color:var(--secondary-text-color)"' : ''}>${esc(n.name)}</span>
            ${n.area ? `<span class="area">${esc(n.area)}</span>` : ''}${kids ? `<span class="badge">${kids}</span>` : ''}</div>
          <div class="meta">${n.type !== 'Coordinator'
            ? `${this._battHtml(this._batt(n))}<span class="hoptxt">${n.hops ?? '?'} ${hopWord(t, n.hops)} ·</span><span class="lq">${n.linkLqi ?? '–'}</span><span class="bar"><i class="bg-${lqiClass(n.linkLqi)}" style="width:${pct}%"></i></span>`
            : t.coordinator}</div>
        </div>${kids && open ? `<div class="kids">${shown.map(row).join('')}</div>` : ''}`;
    };
    const orphans = this._orphans(model);
    return `<div class="list">${row(model.root)}
      ${orphans.length ? `<div class="grp">${t.noParentTitle} (${orphans.length})</div>${orphans.map(row).join('')}` : ''}</div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ZigbeeMeshCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === TAG)) {
  window.customCards.push({type: TAG, name: 'Zigbee Mesh Card', description: 'ZHA and Zigbee2MQTT mesh as a tree, radial map or list.', preview: false});
}
console.info(`%c ZIGBEE-MESH-CARD %c v${VERSION} `, 'background:#1f9d74;color:#fff;border-radius:3px 0 0 3px', 'background:#333;color:#fff;border-radius:0 3px 3px 0');
})();
