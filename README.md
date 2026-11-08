# Zigbee Mesh Card

A Home Assistant Lovelace card that draws your Zigbee mesh, **ZHA and Zigbee2MQTT**, as seen from the coordinator. One card, three layouts the viewer can switch between:

- **Tree** (Strom): coordinator at the top, routers and their end devices below.
- **Radial** (Kruh): coordinator in the centre, one ring per hop.
- **List** (Zoznam): an indented list with LQI bars; works well on a phone.

Each node is coloured by link quality (LQI). Search highlights devices by name, area, model or battery type. Clicking a device shows its model, area, hop count, link LQI, battery and parent, with buttons to collapse its branch or open the HA device page.

- **Zoom:** mouse wheel (or trackpad pinch) zooms the tree and radial layouts around the pointer; drag the background with the mouse to move around. The − / + buttons still work.
- **Batteries:** the list and the info bar show each battery device's level and the battery it needs (for example `2× AA`, `CR2032`).
- **Filters:** every chip under the search box is a toggle (routers, end devices, max hops, weak links, no parent, unavailable, low battery). One click shows only those devices plus the path from the coordinator to them, in every layout. Unavailable devices are tinted red.
- **Unavailable battery devices** show their last known level from history (greyed out; the tooltip has the date).
- **Copying text:** drag across a device name to select it; drag on the empty background to pan.
- **Height:** in a panel view the card fills the window down to the bottom edge.

## Installation

### Manual
1. Copy `zigbee-mesh-card.js` to `/config/www/zigbee-mesh-card/`.
2. Add a dashboard resource: *Settings → Dashboards → ⋮ → Resources → Add*, URL `/local/zigbee-mesh-card/zigbee-mesh-card.js?v=1.0.0`, type *JavaScript module*. Bump `?v=` after each update.
3. Add the card to a dashboard (see below).

### HACS (custom repository)
Add this repository as a custom repository of type *Dashboard*, then install **Zigbee Mesh Card**. A private repository needs a HACS GitHub token that can read it.

## Configuration

```yaml
type: custom:zigbee-mesh-card
networks: [zha, z2m]      # or just zha / z2m
view: tree                # default layout: tree | radial | list
z2m_base_topic: zigbee2mqtt
height: auto              # px, 'fill' (stretch to the bottom of the window) or 'auto' (fill in a panel view, else 600 px)
title: ''                 # default "Zigbee sieť" / "Zigbee mesh"
language: ''              # sk | en, default = HA language
battery_library: true     # look up battery types in the Battery Notes library (see below)
battery_low: 20           # % at or below which a battery counts as low
wheel_zoom: true          # false = wheel scrolls the page as usual (useful on a normal, scrolling dashboard)
```

The layout and network chosen in the card header are remembered per browser (localStorage); the config only sets the default.

## Where the data comes from

Everything goes through Home Assistant, so the dashboard needs no Zigbee2MQTT token.

- **ZHA:** the `zha/devices` WebSocket command (neighbor tables with relationship and LQI). Loads when the card opens.
- **Zigbee2MQTT:** the card publishes `<base_topic>/bridge/request/networkmap` (`type: raw`, `routes: false`) with `mqtt.publish` and reads the answer through the WebSocket `mqtt/subscribe` command. Press **Scan** (Skenovať) to run one. A scan takes a few minutes on a large network (about 3 min for about 170 devices). The last result is cached in the browser.
- Names and areas come from the HA device registry.
- **Battery level:** the device's own `sensor` with `device_class: battery` (or a battery-low `binary_sensor`).
- **Battery type:** a [Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes) battery-type entity when that integration is set up. Otherwise the card downloads the Battery Notes device library once a week from GitHub (via jsDelivr) and matches manufacturer, model, model ID and hardware version with the same rules Battery Notes uses. Set `battery_library: false` to stay offline.

Both WebSocket commands are **admin only**, so the card shows a notice for non-admin users.

## How the tree is built

Zigbee routers have no fixed parent; traffic takes whatever path the mesh chooses. The tree is therefore an estimate:

- **End devices** hang under the router whose neighbor table lists them as `Child` (or the router they list as `Parent`). If several do, the strongest link wins. This is their real parent.
- **Routers** are placed on their best estimated path to the coordinator: the shortest path over router-to-router links, where each link costs `1 + (255 − LQI) / 100`.
- **No known parent** collects devices that no router reports. Sleepy end devices and routers that don't answer neighbor-table requests are the usual cases.

## Development

- `card-test.html` loads the card with a fake `hass` object (ZHA via `callWS`, a simulated 4 s Z2M scan). It needs `data/fixture.js`, which holds real device data and is not in the repository. Generate it with:
  ```sh
  HA_WS=ws://homeassistant.local:8123 node tools/fetch_test_fixture.mjs <file-with-long-lived-token>
  ```
- `mockups/` holds the first layout sketches. They read `data/mesh-data.js`, built by `tools/fetch_zha.mjs` plus `tools/build_data.py`.
- `data/` is git-ignored because it contains real device names and addresses.
