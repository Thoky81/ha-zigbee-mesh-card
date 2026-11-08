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
const VERSION = '1.0.0';
const TAG = 'zigbee-mesh-card';
const VIEWS = ['tree', 'radial', 'list'];
const DEFAULTS = {
  title: '',
  networks: ['zha', 'z2m'],
  view: 'tree',
  z2m_base_topic: 'zigbee2mqtt',
  height: 600,
  language: '',
};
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
    error: 'Chyba', hop: 'skok', hopsN: 'skoky', zoomIn: 'Priblížiť', zoomOut: 'Oddialiť',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fit = (s, max) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode or full */ } },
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
    const cost = 1 + (255 - q) / 100;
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
    if (p) p.children.push(n); else orphans.push(n);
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
  return {
    source: 'zha',
    fetched: new Date().toISOString(),
    nodes: devs.map((d) => {
      const reg = hass.devices?.[d.device_reg_id] || {};
      return {
        id: d.ieee, name: reg.name_by_user || d.user_given_name || reg.name || d.name,
        model: d.model, vendor: d.manufacturer, type: d.device_type, available: d.available,
        area: areaName(hass, reg.area_id || d.area_id), haDevice: d.device_reg_id,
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
    let unsub = null, timer = null, ticker = null;
    const finish = (fn, arg) => { clearTimeout(timer); clearInterval(ticker); if (unsub) unsub(); fn(arg); };
    try {
      unsub = await hass.connection.subscribeMessage((msg) => {
        let p;
        try { p = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload; } catch (e) { return; }
        if (p.transaction && p.transaction !== transaction) return; // someone else's scan
        if (p.status !== 'ok') return finish(reject, new Error(p.error || 'Z2M networkmap failed'));
        finish(resolve, p.data.value);
      }, {type: 'mqtt/subscribe', topic: `${base}/bridge/response/networkmap`});
      await hass.callService('mqtt', 'publish', {
        topic: `${base}/bridge/request/networkmap`,
        payload: JSON.stringify({type: 'raw', routes: false, transaction}),
      });
      ticker = setInterval(() => onTick(Math.round((Date.now() - started) / 1000)), 1000);
      timer = setTimeout(() => finish(reject, new Error('Z2M networkmap timed out')), Z2M_SCAN_TIMEOUT_MS);
    } catch (e) {
      finish(reject, e);
    }
  });
}

/* ---------------- card ---------------- */
const STYLE = `
  :host{display:block;--zmc-good:var(--success-color,#22a06b);--zmc-ok:#8bb93a;--zmc-weak:var(--warning-color,#e2a03f);
    --zmc-bad:var(--error-color,#d9534f);--zmc-unknown:var(--disabled-text-color,#a3a9b7);--zmc-coord:var(--primary-color,#3b6fd8);
    --zmc-router:var(--success-color,#1f9d74);--zmc-end:var(--secondary-text-color,#8a93a6);--zmc-hl:#ffd84d}
  ha-card{display:block;overflow:hidden;color:var(--primary-text-color);container-type:inline-size}
  /* Phone width: drop the room and hop text so device names get the space. */
  @container (max-width:480px){.list .area,.list .hoptxt{display:none}.list .bar{width:34px}}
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
  .view{overflow:auto;border-top:1px solid var(--divider-color);position:relative}
  .msg{padding:24px 16px;color:var(--secondary-text-color);text-align:center}
  .err{color:var(--error-color)}
  svg text{fill:var(--primary-text-color);font-size:12px}
  .link{fill:none;stroke-width:2}
  .good{stroke:var(--zmc-good)}.ok{stroke:var(--zmc-ok)}.weak{stroke:var(--zmc-weak)}.bad{stroke:var(--zmc-bad)}
  .unknown{stroke:var(--zmc-unknown);stroke-dasharray:4 3}
  .bg-good{background:var(--zmc-good)}.bg-ok{background:var(--zmc-ok)}.bg-weak{background:var(--zmc-weak)}.bg-bad{background:var(--zmc-bad)}.bg-unknown{background:var(--zmc-unknown)}
  .node{cursor:pointer}
  .node rect{fill:var(--card-background-color);stroke:var(--divider-color)}
  .node.Coordinator rect{stroke:var(--zmc-coord);stroke-width:2}
  .node.Router rect{stroke:var(--zmc-router)}
  .node.hl rect{fill:var(--zmc-hl);fill-opacity:.35}
  .node.sel rect{stroke:var(--primary-color);stroke-width:2.5}
  .node.off text{fill:var(--secondary-text-color);text-decoration:line-through}
  .node .lqi{fill:var(--secondary-text-color);font-size:11px}
  .list{padding:6px 8px;font-size:14px}
  .row{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;padding:5px 6px;border-radius:8px;cursor:pointer}
  .row:hover{background:var(--secondary-background-color)}
  .row.hl{background:color-mix(in srgb,var(--zmc-hl) 35%,transparent)}
  .row.sel{outline:2px solid var(--primary-color);outline-offset:-2px}
  .nm{display:flex;align-items:center;gap:6px;min-width:0}
  .nm .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .meta{display:flex;align-items:center;gap:8px;color:var(--secondary-text-color);font-size:12px;white-space:nowrap}
  .bar{width:46px;height:6px;border-radius:3px;background:var(--divider-color);overflow:hidden}
  .bar i{display:block;height:100%}
  .tw{width:16px;text-align:center;color:var(--secondary-text-color);user-select:none;flex:none}
  .kids{margin-left:14px;border-left:1px dashed var(--divider-color);padding-left:6px}
  .area{color:var(--secondary-text-color);font-size:12px;white-space:nowrap}
  .badge{font-size:10px;padding:1px 5px;border-radius:4px;border:1px solid var(--divider-color);color:var(--secondary-text-color)}
  .dot{width:10px;height:10px;border-radius:50%;display:inline-block;flex:none}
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
  .zoom button{width:28px;height:28px;border-radius:50%;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer;font-size:16px;line-height:1}
`;

class ZigbeeMeshCard extends HTMLElement {
  static getStubConfig() { return {networks: ['zha', 'z2m'], view: 'tree'}; }

  setConfig(config) {
    const c = {...DEFAULTS, ...(config || {})};
    if (typeof c.networks === 'string') c.networks = [c.networks];
    c.networks = (c.networks || []).filter((n) => n === 'zha' || n === 'z2m');
    if (!c.networks.length) throw new Error("networks must include 'zha' and/or 'z2m'");
    if (!VIEWS.includes(c.view)) throw new Error(`view must be one of ${VIEWS.join(', ')}`);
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
    this._data = {};
    this._model = {};
    this._status = {};
    if (this._built) this._renderShell();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) { this._renderShell(); this._ensureData(); }
  }

  getCardSize() { return Math.ceil(this._config.height / 50) + 3; }
  getGridOptions() { return {columns: 12, min_columns: 6, rows: 'auto'}; }

  get _t() {
    const lang = (this._config.language || this._hass?.locale?.language || this._hass?.language || 'en').slice(0, 2);
    return STRINGS[lang] || STRINGS.en;
  }

  /* ----- data ----- */
  _ensureData() {
    if (this._data[this._net] || this._status[this._net]?.busy) return this._render();
    if (this._net === 'zha') return this._refreshZha();
    const cached = store.get(`${this._key}:z2m-cache`);
    if (cached) {
      try { this._setData('z2m', JSON.parse(cached)); } catch (e) { /* stale cache format */ }
    }
    this._render();
  }

  _setData(net, data) {
    this._data[net] = data;
    this._model[net] = buildTree(data);
  }

  async _refreshZha() {
    this._status.zha = {busy: true};
    this._render();
    try {
      this._setData('zha', await loadZha(this._hass));
      this._status.zha = {};
    } catch (e) {
      this._status.zha = {error: this._wsError(e)};
    }
    this._render();
  }

  async _scanZ2m() {
    this._status.z2m = {busy: true, secs: 0};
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
      this._status.z2m = {error: this._wsError(e)};
    }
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
          <input type="search" id="q" placeholder="${esc(t.search)}">
          <button class="btn" id="refresh"></button>
        </div>
        <div class="stats" id="stats"></div>
        <div class="view" id="view" style="max-height:${Number(c.height) || 600}px"></div>
        <div id="info"></div>
        <div class="foot"><div class="legend">
          <span><i class="sw bg-good"></i>≥150</span><span><i class="sw bg-ok"></i>90–149</span>
          <span><i class="sw bg-weak"></i>50–89</span><span><i class="sw bg-bad"></i>&lt;50</span>
          <span><i class="dot" style="background:var(--zmc-coord)"></i>${t.Coordinator}</span>
          <span><i class="dot" style="background:var(--zmc-router)"></i>${t.Router}</span>
          <span><i class="dot" style="background:var(--zmc-end);width:7px;height:7px"></i>${t.EndDevice}</span>
        </div><div id="fetched"></div></div>
      </ha-card>`;
    const root = this.shadowRoot;
    root.getElementById('viewSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this._view = b.dataset.view; store.set(`${this._key}:view`, this._view); this._render();
    });
    root.getElementById('netSeg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this._net = b.dataset.net; store.set(`${this._key}:net`, this._net);
      this._collapsed.clear(); this._selected = null; this._ensureData();
    });
    root.getElementById('q').addEventListener('input', (e) => { this._q = e.target.value.trim().toLowerCase(); this._render(); });
    root.getElementById('refresh').addEventListener('click', () => (this._net === 'zha' ? this._refreshZha() : this._scanZ2m()));
    root.getElementById('view').addEventListener('click', (e) => this._onViewClick(e));
    root.getElementById('info').addEventListener('click', (e) => this._onInfoClick(e));
  }

  /* ----- interaction ----- */
  _onViewClick(e) {
    const z = e.target.closest('[data-zoom]');
    if (z) { this._zoom = Math.min(3, Math.max(0.4, this._zoom * (z.dataset.zoom === 'in' ? 1.25 : 0.8))); return this._render(); }
    const tw = e.target.closest('.tw');
    const el = e.target.closest('[data-id]');
    if (!el) return;
    const id = el.dataset.id;
    if (tw) return this._toggle(id);
    this._selected = this._selected === id ? null : id;
    this._render();
  }

  _onInfoClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'toggle') this._toggle(this._selected);
    if (b.dataset.act === 'open') {
      history.pushState(null, '', `/config/devices/device/${b.dataset.dev}`);
      window.dispatchEvent(new CustomEvent('location-changed'));
    }
  }

  _toggle(id) {
    this._collapsed.has(id) ? this._collapsed.delete(id) : this._collapsed.add(id);
    this._render();
  }

  _matches(n) { return !!this._q && [n.name, n.area, n.model].some((v) => v && v.toLowerCase().includes(this._q)); }
  _subtreeMatch(n) { return this._matches(n) || n.children.some((c) => this._subtreeMatch(c)); }
  _isCollapsed(n) { return this._collapsed.has(n.id) && !(this._q && n.children.some((c) => this._subtreeMatch(c))); }
  _kids(n) { return this._isCollapsed(n) ? [] : n.children; }
  _count(n) { return n.children.reduce((s, c) => s + 1 + this._count(c), 0); }
  _color(n) { return n.type === 'Coordinator' ? 'var(--zmc-coord)' : n.type === 'Router' ? 'var(--zmc-router)' : 'var(--zmc-end)'; }
  _cls(n) { return `node ${n.type} ${this._matches(n) ? 'hl' : ''} ${n.available === false ? 'off' : ''} ${this._selected === n.id ? 'sel' : ''}`; }

  /* ----- render ----- */
  _render() {
    if (!this._built) return;
    const root = this.shadowRoot, t = this._t;
    root.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === this._view));
    root.querySelectorAll('#netSeg button').forEach((b) => b.classList.toggle('on', b.dataset.net === this._net));
    const st = this._status[this._net] || {};
    const btn = root.getElementById('refresh');
    btn.disabled = !!st.busy;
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
      view.innerHTML = `<div class="msg ${st.error ? 'err' : ''}">${esc(st.error || (st.busy ? (this._net === 'z2m' ? t.scanNote : t.loading) : t.noData))}</div>`;
      return;
    }
    const s = model.stats;
    root.getElementById('stats').innerHTML = `<span class="chip"><b>${s.routers}</b> ${t.routers}</span>
      <span class="chip"><b>${s.endDevices}</b> ${t.endDevices}</span><span class="chip"><b>${s.maxHops}</b> ${t.maxHops}</span>
      <span class="chip"><b>${s.weak}</b> ${t.weak}</span>${s.orphans ? `<span class="chip"><b>${s.orphans}</b> ${t.noParent}</span>` : ''}
      ${st.error ? `<span class="chip err">${esc(st.error)}</span>` : ''}`;
    const scroll = [view.scrollLeft, view.scrollTop];
    const html = this._view === 'tree' ? this._renderTree(model) : this._view === 'radial' ? this._renderRadial(model) : this._renderList(model);
    const zoom = this._view === 'list' ? '' : `<div class="zoom"><button data-zoom="out" title="${t.zoomOut}">−</button><button data-zoom="in" title="${t.zoomIn}">+</button></div>`;
    view.innerHTML = zoom + html;
    [view.scrollLeft, view.scrollTop] = scroll;
    this._renderInfo(model);
  }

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
      ${n.children.length ? `<span class="m">${n.children.length} ${t.connected}</span>` : ''}
      ${n.available === false ? `<span class="err">${t.unavailable}</span>` : ''}
      <span class="acts">
        ${n.children.length && this._view !== 'list' ? `<button class="btn" data-act="toggle">${this._collapsed.has(n.id) ? t.expand : t.collapse}</button>` : ''}
        ${n.haDevice ? `<button class="btn" data-act="open" data-dev="${esc(n.haDevice)}">${t.open}</button>` : ''}
      </span></div>`;
  }

  _renderTree(model) {
    const t = this._t, Z = this._zoom;
    const COL = 245, ROW = 30, W = 205, H = 24, PAD = 12;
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
    model.orphans.forEach((n, i) => pos.set(n.id, {x: COL, y: orphanTop + ROW + i * ROW}));
    const ps = [...pos.values()];
    const w = Math.max(...ps.map((p) => p.x)) + W + PAD * 2;
    const h = Math.max(...ps.map((p) => p.y)) + H + PAD * 2;
    let links = '', boxes = '';
    const box = (n) => {
      const p = pos.get(n.id);
      const more = this._isCollapsed(n) && n.children.length ? ` +${this._count(n)}` : '';
      return `<g class="${this._cls(n)}" data-id="${esc(n.id)}" transform="translate(${p.x},${p.y})">
        <rect width="${W}" height="${H}" rx="7"/>
        <circle cx="12" cy="${H / 2}" r="${n.type === 'EndDevice' ? 3.5 : 5}" fill="${this._color(n)}"/>
        <text x="22" y="${H / 2 + 4}">${esc(fit(n.name, more ? 19 : 23) + more)}</text>
        ${n.linkLqi != null ? `<text class="lqi" x="${W - 6}" y="${H / 2 + 4}" text-anchor="end">${n.linkLqi}</text>` : ''}
        <title>${esc(n.name)}</title></g>`;
    };
    const walk = (n) => {
      const p = pos.get(n.id);
      for (const c of this._kids(n)) {
        const q = pos.get(c.id);
        const x1 = p.x + W, y1 = p.y + H / 2, x2 = q.x, y2 = q.y + H / 2, mx = (x1 + x2) / 2;
        links += `<path class="link ${lqiClass(c.linkLqi)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`;
        walk(c);
      }
      boxes += box(n);
    };
    walk(model.root);
    let extra = '';
    if (model.orphans.length) {
      extra = `<text x="${COL}" y="${orphanTop + ROW - 8}" style="fill:var(--secondary-text-color);font-weight:600">${t.noParentTitle} (${model.orphans.length})</text>`;
      model.orphans.forEach((n) => (boxes += box(n)));
    }
    return `<svg width="${w * Z}" height="${h * Z}" viewBox="${-PAD} ${-PAD} ${w} ${h}">${links}${extra}${boxes}</svg>`;
  }

  _renderRadial(model) {
    const t = this._t, RING = 120;
    const leaves = (n) => { const k = this._kids(n); return k.length ? k.reduce((s, c) => s + leaves(c), 0) : 1; };
    const depthOf = (n) => { const k = this._kids(n); return k.length ? 1 + Math.max(...k.map(depthOf)) : 0; };
    const maxDepth = depthOf(model.root);
    const R = Math.max(1, maxDepth) * RING + 160;
    const pos = new Map();
    const place = (n, a0, a1, depth) => {
      pos.set(n.id, {a: (a0 + a1) / 2, r: depth * RING});
      const total = leaves(n);
      let cur = a0;
      for (const c of this._kids(n)) { const span = ((a1 - a0) * leaves(c)) / total; place(c, cur, cur + span, depth + 1); cur += span; }
    };
    place(model.root, 0, Math.PI * 2, 0);
    const xy = (p) => [Math.cos(p.a - Math.PI / 2) * p.r, Math.sin(p.a - Math.PI / 2) * p.r];
    let rings = '', links = '', dots = '';
    for (let i = 1; i <= maxDepth; i++) {
      rings += `<circle r="${i * RING}" fill="none" stroke="var(--divider-color)" stroke-dasharray="3 5"/>
        <text x="4" y="${-i * RING - 4}" style="fill:var(--secondary-text-color);font-size:11px">${i} ${i > 1 ? t.hopsN : t.hop}</text>`;
    }
    const walk = (n) => {
      const p = pos.get(n.id);
      const [x1, y1] = xy(p);
      for (const c of this._kids(n)) {
        const q = pos.get(c.id);
        const [x2, y2] = xy(q);
        const [mx, my] = xy({a: q.a, r: p.r});
        links += `<path class="link ${lqiClass(c.linkLqi)}" d="M${x1},${y1} Q${mx},${my} ${x2},${y2}"/>`;
        walk(c);
      }
      const r = n.type === 'Coordinator' ? 11 : n.type === 'Router' ? 7 : 4.5;
      const deg = (p.a * 180) / Math.PI - 90;
      const flip = deg > 90 && deg < 270;
      const more = this._isCollapsed(n) && n.children.length ? ` +${this._count(n)}` : '';
      const label = n.type === 'Coordinator' ? '' : `<text transform="rotate(${flip ? deg + 180 : deg})" x="${flip ? -(p.r + 10) : p.r + 10}" y="4"
        text-anchor="${flip ? 'end' : 'start'}" style="font-size:11px">${esc(fit(n.name, 26) + more)}</text>`;
      const hl = this._matches(n) || this._selected === n.id;
      dots += `<g class="${this._cls(n)}" data-id="${esc(n.id)}">
        ${hl ? `<circle cx="${x1}" cy="${y1}" r="${r + 6}" fill="${this._selected === n.id ? 'var(--primary-color)' : 'var(--zmc-hl)'}" opacity=".45"/>` : ''}
        <circle cx="${x1}" cy="${y1}" r="${r}" fill="${this._color(n)}" stroke="var(--card-background-color)" stroke-width="2"/>${label}
        <title>${esc(n.name)}</title></g>`;
    };
    walk(model.root);
    const size = R * 2;
    const px = Math.round(Math.min(size, 900) * this._zoom);
    return `<svg width="${px}" height="${px}" viewBox="${-R} ${-R} ${size} ${size}" style="display:block;margin:auto">${rings}${links}${dots}</svg>
      ${model.orphans.length ? `<div class="grp">${t.noParentTitle} (${model.orphans.length}): <span style="font-weight:400">${model.orphans.map((n) => esc(n.name)).join(', ')}</span></div>` : ''}`;
  }

  _renderList(model) {
    const t = this._t;
    const row = (n) => {
      const kids = n.children.length;
      const open = !this._isCollapsed(n);
      const pct = n.linkLqi != null ? Math.round((n.linkLqi / 255) * 100) : 0;
      return `<div class="row ${this._matches(n) ? 'hl' : ''} ${this._selected === n.id ? 'sel' : ''}" data-id="${esc(n.id)}">
          <div class="nm"><span class="tw">${kids ? (open ? '▾' : '▸') : ''}</span>
            <i class="dot" style="background:${this._color(n)}${n.type === 'EndDevice' ? ';width:7px;height:7px' : ''}"></i>
            <span class="t" ${n.available === false ? 'style="text-decoration:line-through;color:var(--secondary-text-color)"' : ''}>${esc(n.name)}</span>
            ${n.area ? `<span class="area">${esc(n.area)}</span>` : ''}${kids ? `<span class="badge">${kids}</span>` : ''}</div>
          <div class="meta">${n.type !== 'Coordinator'
            ? `<span class="hoptxt">${n.hops ?? '?'} ${n.hops === 1 ? t.hop : t.hopsN} ·</span> ${n.linkLqi ?? '–'}<span class="bar"><i class="bg-${lqiClass(n.linkLqi)}" style="width:${pct}%"></i></span>`
            : t.coordinator}</div>
        </div>${kids && open ? `<div class="kids">${n.children.map(row).join('')}</div>` : ''}`;
    };
    return `<div class="list">${row(model.root)}
      ${model.orphans.length ? `<div class="grp">${t.noParentTitle} (${model.orphans.length})</div>${model.orphans.map(row).join('')}` : ''}</div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ZigbeeMeshCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === TAG)) {
  window.customCards.push({type: TAG, name: 'Zigbee Mesh Card', description: 'ZHA and Zigbee2MQTT mesh as a tree, radial map or list.', preview: false});
}
console.info(`%c ZIGBEE-MESH-CARD %c v${VERSION} `, 'background:#1f9d74;color:#fff;border-radius:3px 0 0 3px', 'background:#333;color:#fff;border-radius:0 3px 3px 0');
})();
