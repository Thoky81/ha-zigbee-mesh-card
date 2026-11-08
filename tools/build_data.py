"""Bundle data/zha.json and data/z2m_networkmap.json into data/mesh-data.js for the local mockups.

Both networks end up in one schema:
  {source, fetched, nodes: [{id, nwk, name, model, vendor, type, lqi, available, area,
                             neighbors: [{id, rel, lqi, type}]}]}
A neighbor row means "this node hears that neighbor with this LQI".
file:// pages cannot fetch() JSON, so the result is a plain script that sets window.MESH_DATA.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

# Z2M raw networkmap relationship codes (zigbee-herdsman LQI table).
Z2M_REL = {0: "Parent", 1: "Child", 2: "Sibling", 3: "NoneOfTheAbove", 4: "PreviousChild"}


def load_zha():
    p = DATA / "zha.json"
    return json.loads(p.read_text()) if p.exists() else None


def load_z2m():
    p = DATA / "z2m_networkmap.json"
    if not p.exists():
        return None
    raw = json.loads(p.read_text())
    value = raw.get("data", {}).get("value", raw)
    nodes = {}
    for n in value["nodes"]:
        d = n.get("definition") or {}
        nodes[n["ieeeAddr"]] = {
            "id": n["ieeeAddr"],
            "nwk": n.get("networkAddress"),
            "name": n.get("friendlyName") or n["ieeeAddr"],
            "model": d.get("model") or n.get("modelID"),
            "vendor": d.get("vendor") or n.get("manufacturerName"),
            "type": n.get("type"),
            "lqi": None,
            "available": n.get("failed") in (None, [], False),
            "area": None,
            "neighbors": [],
        }
    # In the raw map, a link's target is the device whose neighbor table was read,
    # and the source is the neighbor it lists.
    for link in value["links"]:
        owner = nodes.get(link["target"]["ieeeAddr"])
        if owner is None:
            continue
        src = link["source"]["ieeeAddr"]
        owner["neighbors"].append({
            "id": src,
            "rel": Z2M_REL.get(link.get("relationship"), str(link.get("relationship"))),
            "lqi": link.get("linkquality") or link.get("lqi") or 0,
            "type": nodes.get(src, {}).get("type"),
        })
    return {"source": "z2m", "fetched": raw.get("fetched"), "nodes": list(nodes.values())}


def main():
    bundle = {"zha": load_zha(), "z2m": load_z2m()}
    out = DATA / "mesh-data.js"
    out.write_text("window.MESH_DATA = " + json.dumps(bundle, ensure_ascii=False) + ";\n")
    for key, net in bundle.items():
        print(key, "missing" if net is None else f"{len(net['nodes'])} nodes")
    print("wrote", out)


if __name__ == "__main__":
    main()
