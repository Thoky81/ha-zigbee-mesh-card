// Turn a flat neighbor-table dump into a tree rooted at the coordinator.
// Shared by the mockups and (later) the Lovelace card.
//
// Zigbee has no single "parent" for routers: they route through the mesh. So:
//  - routers get the path to the coordinator that the strongest links suggest
//    (shortest path where a link costs 1 hop plus a penalty for low LQI);
//  - end devices get their real parent: the router whose neighbor table lists them as Child.
(function (global) {
  const ROUTERISH = new Set(["Coordinator", "Router"]);

  function lqiClass(lqi) {
    if (lqi == null) return "unknown";
    if (lqi >= 150) return "good";
    if (lqi >= 90) return "ok";
    if (lqi >= 50) return "weak";
    return "bad";
  }

  function buildTree(net) {
    const nodes = new Map(net.nodes.map((n) => [n.id, { ...n, children: [], parent: null, linkLqi: null, hops: null }]));
    const root = [...nodes.values()].find((n) => n.type === "Coordinator");
    if (!root) return null;

    // Link quality per pair, both directions kept; the tree uses the average of what is known.
    const pair = new Map();
    const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    for (const n of nodes.values()) {
      for (const nb of n.neighbors || []) {
        if (!nodes.has(nb.id) || !nb.lqi) continue;
        const k = key(n.id, nb.id);
        const e = pair.get(k) || { a: n.id, b: nb.id, lqis: [], rels: [] };
        e.lqis.push(nb.lqi);
        e.rels.push({ from: n.id, to: nb.id, rel: nb.rel });
        pair.set(k, e);
      }
    }
    const linkLqi = (a, b) => {
      const e = pair.get(key(a, b));
      return e ? Math.round(e.lqis.reduce((s, x) => s + x, 0) / e.lqis.length) : null;
    };

    // Routers: Dijkstra from the coordinator over router-router links.
    const adj = new Map();
    for (const e of pair.values()) {
      const A = nodes.get(e.a), B = nodes.get(e.b);
      if (!ROUTERISH.has(A.type) || !ROUTERISH.has(B.type)) continue;
      const q = linkLqi(e.a, e.b);
      const cost = 1 + (255 - q) / 100;
      (adj.get(e.a) || adj.set(e.a, []).get(e.a)).push({ to: e.b, cost, q });
      (adj.get(e.b) || adj.set(e.b, []).get(e.b)).push({ to: e.a, cost, q });
    }
    const dist = new Map([[root.id, 0]]);
    const done = new Set();
    root.hops = 0;
    while (true) {
      let cur = null, best = Infinity;
      for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; cur = id; }
      if (cur == null) break;
      done.add(cur);
      for (const { to, cost, q } of adj.get(cur) || []) {
        const nd = best + cost;
        if (nd < (dist.get(to) ?? Infinity)) {
          dist.set(to, nd);
          const child = nodes.get(to);
          child.parent = cur;
          child.linkLqi = q;
          child.hops = nodes.get(cur).hops + 1;
        }
      }
    }

    // End devices: their parent is whoever lists them as Child (or whom they list as Parent).
    for (const e of pair.values()) {
      for (const r of e.rels) {
        let parentId = null, childId = null;
        if (r.rel === "Child") { parentId = r.from; childId = r.to; }
        else if (r.rel === "Parent") { parentId = r.to; childId = r.from; }
        if (!parentId) continue;
        const child = nodes.get(childId), parent = nodes.get(parentId);
        if (!child || !parent || child.type !== "EndDevice" || !ROUTERISH.has(parent.type)) continue;
        const q = linkLqi(parentId, childId);
        if (child.parent == null || (q ?? 0) > (child.linkLqi ?? 0)) { child.parent = parentId; child.linkLqi = q; }
      }
    }

    const orphans = [];
    for (const n of nodes.values()) {
      if (n === root) continue;
      const p = n.parent && nodes.get(n.parent);
      if (p) p.children.push(n);
      else orphans.push(n);
    }
    // Hops for end devices follow their parent.
    const setHops = (n, h) => { n.hops = h; n.children.forEach((c) => setHops(c, h + 1)); };
    setHops(root, 0);

    const order = { Router: 0, EndDevice: 1 };
    const sortRec = (n) => {
      n.children.sort((a, b) => (order[a.type] ?? 2) - (order[b.type] ?? 2) || a.name.localeCompare(b.name));
      n.children.forEach(sortRec);
    };
    sortRec(root);
    orphans.sort((a, b) => a.name.localeCompare(b.name));

    const all = [...nodes.values()];
    const stats = {
      routers: all.filter((n) => n.type === "Router").length,
      endDevices: all.filter((n) => n.type === "EndDevice").length,
      orphans: orphans.length,
      weak: all.filter((n) => n !== root && n.linkLqi != null && n.linkLqi < 50).length,
      maxHops: Math.max(...all.map((n) => n.hops ?? 0)),
    };
    return { root, orphans, stats, nodes };
  }

  global.MeshTree = { buildTree, lqiClass };
})(window);
